// One verified contact for a company that passed the fit gate, through the
// club's Apollo account. This file can look people up. It cannot create a
// contact, enroll anyone or send.
import {
  ApolloFailure,
  list,
  num,
  object,
  str,
  transport,
  type Transport,
} from "../../../../src/lib/outreach/apollo.ts";
import type { Row } from "../../../../src/lib/outreach/contract.ts";
import { risk } from "../../../../src/lib/outreach/events.ts";
import { canonical, contactSchema, initialPolicy } from "../../../../src/lib/outreach/policy.ts";
import { lookupTitles, verifiedPerson } from "../../../../src/lib/outreach/push.ts";
import { domainsOf, lookupReady, sponsorOrder, titleMatch } from "../../../../src/lib/outreach/targeting.ts";
import { must, type Found, type Store } from "./store.ts";

export type Apollo = { request: Transport; blocked: string[]; cap: number };
export function clubApollo(
  key: string,
  blocked: string[],
  cap: number,
  fetcher: typeof fetch = fetch,
  wait?: (ms: number) => Promise<void>,
): Apollo {
  return { request: transport(key, 600, fetcher, wait), blocked, cap };
}
export async function account(store: Store, api: Apollo) {
  const p = await api.request("GET", "/users/api_profile");
  const team = str(p.team_id);
  must(team, "Apollo did not say which team this key belongs to.");
  must(!api.blocked.includes(team), "This Apollo key belongs to a personal account. Use the club's key.");
  const login = str(p.email);
  return {
    team,
    login: login.replace(/^(.{2}).*(@.*)$/, "$1…$2"),
    confirmed: store.config("apollo_team") === team,
  };
}
export async function confirm(store: Store, api: Apollo, team: string) {
  const a = await account(store, api);
  must(a.team === team, "That is not the team behind the connected key.");
  store.config("apollo_team", team);
  return { ...a, confirmed: true };
}
export async function findContact(store: Store, api: Apollo, id: string, zone: string) {
  const lead = store.company(id);
  must(
    !store.fact(id, "contact"),
    "This company already had its lookup. A second contact needs a person's decision.",
  );
  must(
    lookupReady(lead.result.gate),
    "No credits spent. This company has not passed the fit gate: " + lead.result.gate.issues.join("; ") + ".",
  );
  // Checked before any paid request: a bad zone would discard the match.
  must(contactSchema.shape.zone.safeParse(zone).success, "No credits spent. Use a time zone such as America/Detroit.");
  const { confirmed } = await account(store, api);
  must(confirmed, "The user must confirm that the connected Apollo account belongs to the club first.");
  must(store.spent("apollo") + 2 <= api.cap, "The Apollo credit cap of " + api.cap + " is reached.");
  const policy = initialPolicy;
  // Written before the request. If the answer is lost, the company stays
  // closed for a person to check, and no credit is spent on it twice.
  store.saveFact(id, "contact", {
    staff: null,
    org: "",
    person: null,
    note: "Lookup started, no answer saved. Check Apollo's credit log.",
    checked: store.today(),
  });
  // Every failure leaves its step and status in the spend log, never a response
  // body or key. A refused key or plan is a clear no: it costs nothing and the
  // company can be tried again. A lost answer keeps it closed and counted.
  const paid = (why: string) => {
    store.spend("apollo", 1, why, id);
    return Number(store.db.prepare("select max(id) id from spend where company=?").get(id)!.id);
  };
  const failed =
    (step: string, row?: number) =>
    (error: unknown): never => {
      const status = error instanceof ApolloFailure ? error.status : 0;
      const refused = status === 401 || status === 403;
      const why = step + (refused ? " refused" : " failed") + " (status " + status + ")";
      if (row === undefined) store.spend("apollo", 0, why, id);
      else store.db.prepare("update spend set why=?,credits=? where id=?").run(why, refused ? 0 : 1, row);
      if (refused) store.db.prepare("delete from facts where company=? and kind='contact'").run(id);
      else
        store.saveFact(id, "contact", {
          ...store.fact<Found>(id, "contact")!,
          note: "Lookup stopped: " + why + ". Check Apollo's credit log.",
        });
      throw error;
    };
  const size = paid("company size");
  const { organization } = await api
    .request("GET", "/organizations/enrich", {
      params: { domain: lead.domain },
      write: true,
    })
    .catch(failed("company size", size));
  const org = object(organization);
  const staff = num(org.estimated_num_employees);
  const domain = canonical(str(org.primary_domain));
  const save = (note: string, person: Found["person"] = null) => {
    store.saveFact(id, "contact", { staff, org: str(org.id), person, note, checked: store.today() });
    return { staff, title: person?.title ?? null, verified: !!person, note };
  };
  const parent = canonical(
    str(object(org.ultimate_parent_organization).primary_domain) ||
      str(object(org.owned_by_organization).primary_domain),
  );
  if (!(
    str(org.id) &&
    staff !== null &&
    Number.isInteger(staff) &&
    domainsOf(lead).includes(domain) &&
    (!parent || domainsOf(lead).includes(parent))
  ))
    return save("Apollo returned a different company, an unlisted parent or no headcount. Check it by hand.");
  if (staff < 10) return save("Fewer than 10 employees. No person lookup.");
  const search = await api
    .request("POST", "/mixed_people/api_search", {
      params: {
        "q_organization_domains_list[]": [domain],
        "person_titles[]": lookupTitles(staff, policy),
        include_similar_titles: true,
        "contact_email_status[]": ["verified"],
        page: 1,
        per_page: 100,
      },
    })
    .catch(failed("people search"));
  const best = list(search.people)
    .filter((c) => c.has_email === true && str(c.id) && titleMatch(str(c.title), staff, policy))
    .sort(
      (a, b) =>
        sponsorOrder(str(a.title), lead, policy) - sponsorOrder(str(b.title), lead, policy) ||
        str(a.id).localeCompare(str(b.id)),
    )[0];
  if (!best) return save("Nobody matches the size and title rules.");
  const one = paid("one person");
  const { person } = await api
    .request("POST", "/people/match", {
      params: {
        id: str(best.id),
        reveal_personal_emails: false,
        reveal_phone_number: false,
        run_waterfall_email: false,
        run_waterfall_phone: false,
      },
      write: true,
    })
    .catch(failed("one person", one));
  const match = object(person);
  if (match.id !== best.id || match.email_unsubscribed === true || risk(match) || !match.email)
    return save("No verified work address.");
  try {
    const row = { ...lead, contact: null, choices: { ...lead.choices, timeZone: zone } } as unknown as Row;
    return save("Verified work address and role.", verifiedPerson(match, row, staff, store.today(), policy));
  } catch {
    return save("The match did not pass the title, employer or address checks.");
  }
}
