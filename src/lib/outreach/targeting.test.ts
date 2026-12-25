import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initialPolicy as p, type Contact } from "./policy.ts";
import {
  activityWarning,
  assess,
  chooseContact,
  gate,
  headcountWarning,
  lookupReady,
  rank,
  sponsorPlan,
  titleMatch,
  verified,
} from "./targeting.ts";
import { lookupTitles } from "./push.ts";
import { ApolloFailure } from "./apollo.ts";
import { findContact } from "../../../scripts/outreach/v2/link/contacts.ts";
import { openStore } from "../../../scripts/outreach/v2/link/store.ts";
import { synthetic, fixtureDay as day } from "../../../scripts/outreach/v2/synthetic.ts";

const ago = (days: number) => new Date(Date.parse(day) - days * 86400000).toISOString().slice(0, 10);

test("people who own the work pass at each size", () => {
  const owners: [number, string[]][] = [
    [
      150000,
      [
        "Senior Director, Supply Chain Analytics, Global Data Office",
        "Global Director, Supply Chain Planning",
        "Director of Engineering",
        "VP of Engineering",
        "Head of Product",
        "Senior Manager, Manufacturing Engineering",
        "Sr. Manager, Manufacturing Engineering",
        "Global Vice President, Advanced Manufacturing",
        "SVP, Operations",
        "Director of R&D",
        "Senior Software Engineering Manager",
      ],
    ],
    [300, ["Plant Manager", "Head of Product", "Engineering Manager", "Director of Data", "Founder", "COO"]],
    [60, ["Head of Operations", "VP of Product", "Founder", "Co-Founder & CTO", "CEO", "President"]],
  ];
  for (const [size, titles] of owners)
    for (const title of titles) assert.ok(titleMatch(title, size, p), size + " " + title);
});
test("people who do not own the work fail at every size", () => {
  const others = [
    "Former Director of Engineering",
    "Retired VP of Operations",
    "Assistant Plant Manager",
    "Executive Assistant to the CEO",
    "Engineering Intern",
    "Engineering Recruiter",
    "Operations Coordinator",
    "Product Advisor",
    "Board Member",
    "Board Director, Technology",
    "Chief of Staff, Operations",
    "Marketing Manager",
    "Sales Director",
    "Product Marketing Manager",
    "Account Manager",
    "Director of Product Marketing",
    "Director, Sales Operations",
    "VP of Sales / Engineering",
    "Director of Sales and Operations",
    "Software Engineer",
  ];
  for (const size of [60, 300, 150000])
    for (const title of others) assert.ok(!titleMatch(title, size, p), size + " " + title);
  assert.ok(!titleMatch("Engineering Manager", 150000, p));
  assert.ok(!titleMatch("Chief Executive Officer", 150000, p));
});
test("the service line's function ranks first, then seniority", () => {
  const lead = synthetic(0);
  lead.research.service = "operations";
  const pick = (titles: string[]) => {
    const people: Contact[] = titles.map((title, i) => ({
      ...lead.contact!,
      title,
      apolloPersonId: "p" + i,
      alumReference: "",
    }));
    return chooseContact(people, lead, day, p)?.title;
  };
  assert.equal(pick(["Director of Operations", "VP of Operations"]), "VP of Operations");
  assert.equal(pick(["VP of Product", "Director of Supply Chain"]), "Director of Supply Chain");
});
test("the lookup list stays small enough for a request URL and passes its own rules", () => {
  for (const size of [60, 300, 150000]) {
    const titles = lookupTitles(size, p);
    const query = new URLSearchParams(titles.map((t) => ["person_titles[]", t])).toString();
    assert.ok(query.length < 6000, size + " " + query.length);
    assert.deepEqual(
      titles.filter((t) => !titleMatch(t, size, p)),
      [],
    );
  }
});
test("unknown headcount and old activity warn without blocking, and score no staff points", () => {
  const c = synthetic();
  c.contact = null;
  c.research.staff = null;
  c.research.sizeSignal = c.research.directoryStaff = null;
  c.research.activity.date = "";
  const g = gate(c, day);
  assert.equal(g.status, "pass");
  assert.deepEqual(g.warnings, [headcountWarning, activityWarning]);
  assert.ok(lookupReady(g));
  assert.ok(!lookupReady(undefined));
  c.research.priorHold = "Confirm who owns the relationship.";
  assert.ok(!lookupReady(gate(c, day)));
  c.research.priorHold = "";
  const result = assess(c, day, p);
  assert.match(result.factors[1].reason, /Headcount unconfirmed/);
  assert.ok(result.factors[1].points <= p.weights.raised);
  assert.equal(rank([c], day, p)[0].tier, "C");
  assert.match(sponsorPlan(c, day, p), /Headcount unconfirmed/);
  c.research.staff = 9;
  assert.equal(gate(c, day).status, "cut");
});
test("an Apollo contact still needs at least 10 staff to count as verified", () => {
  const c = synthetic();
  const contact = c.contact!;
  const domains = [c.domain];
  assert.ok(verified(contact, domains, day, p));
  assert.ok(!verified({ ...contact, apolloStaff: null }, domains, day, p));
  assert.ok(!verified({ ...contact, apolloStaff: 9 }, domains, day, p));
});
test("the client and opt-out check lasts 30 days", () => {
  const c = synthetic();
  c.screen = null;
  c.research.ledgerCheckedOn = ago(30);
  assert.equal(gate(c, day).status, "pass");
  c.research.ledgerCheckedOn = ago(31);
  assert.deepEqual(gate(c, day).issues, ["Check clients, opt-outs and open conversations"]);
});
test("a refused or lost Apollo request leaves its status, and only a lost one is counted", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "outreach-refusal-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const lead = { ...synthetic(0), contact: null };
  writeFileSync(join(folder, "audit.json"), JSON.stringify({ results: [lead], review: [] }));
  const store = openStore(folder, join(folder, "audit.json"), () => new Date(day + "T12:00:00Z"));
  store.config("apollo_team", "club");
  let failAt = "";
  let status = 403;
  const api = {
    blocked: [],
    cap: 10,
    request: async (_method: string, path: string) => {
      if (path === failAt) throw new ApolloFailure(status);
      if (path === "/users/api_profile") return { team_id: "club", email: "outreach@club.example" };
      if (path === "/organizations/enrich")
        return {
          organization: {
            id: "o1",
            primary_domain: lead.domain,
            estimated_num_employees: 42,
          },
        };
      return { people: [{ id: "p1", title: "Founder", has_email: true }] };
    },
  };
  const log = () =>
    store.db
      .prepare("select credits,why from spend order by id")
      .all()
      .map((r) => r.credits + " " + r.why);
  const run = () => assert.rejects(findContact(store, api, lead.id, "America/Detroit"), ApolloFailure);

  failAt = "/organizations/enrich";
  await run();
  assert.deepEqual(log(), ["0 company size refused (status 403)"]);
  assert.equal(store.fact(lead.id, "contact"), null);

  failAt = "/people/match";
  status = 401;
  await run();
  assert.deepEqual(log().slice(1), ["1 company size", "0 one person refused (status 401)"]);
  assert.equal(store.spent("apollo"), 1);
  assert.equal(store.fact(lead.id, "contact"), null);

  failAt = "/mixed_people/api_search";
  status = 500;
  await run();
  assert.deepEqual(log().slice(3), ["1 company size", "0 people search failed (status 500)"]);
  assert.match(store.fact<{ note: string }>(lead.id, "contact")!.note, /status 500/);
});
