// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireBoard } from "@/lib/auth";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/seo";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import LinkMaker from "./link-maker";
import { summarizeLinks } from "./summary";
import { summarizeFunnel, NO_LINK } from "./funnel";

export const metadata: Metadata = { title: "Rush links" };

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export default async function RushLinksPage() {
  const user = await requireBoard();
  const cycleId = await selectWorkspaceCycle(user.memberships, "WORKSPACE_ACCESS");
  if (!cycleId) redirect("/member");
  const supabase = await createClient();
  const since = daysAgo(120);
  const [visitsResult, signupsResult, checkinsResult, applicationsResult] = await Promise.all([
    supabase.from("link_visits").select("source,day,visits").gte("day", since),
    supabase.from("interest_signups").select("email,how_heard").eq("cycle_id", cycleId),
    supabase.from("checkins").select("pnm_id,pnms(normalized_contact),events!inner(cycle_id)").eq("events.cycle_id", cycleId),
    supabase.from("applications").select("pnm_id,status,pnms(normalized_contact)").eq("cycle_id", cycleId),
  ]);
  // link_visits arrives with its own migration; until then the page still shows sign-ups and the funnel.
  if (visitsResult.error) console.error("link visit counts failed", visitsResult.error);
  if (signupsResult.error) throw signupsResult.error;
  if (checkinsResult.error) console.error("funnel checkins failed", checkinsResult.error);
  if (applicationsResult.error) console.error("funnel applications failed", applicationsResult.error);
  const visits = visitsResult.data ?? [];
  const signups = signupsResult.data ?? [];
  const rows = summarizeLinks(visits, signups, new Date());
  type Person = { pnm_id: string; pnms: { normalized_contact: string | null } | null };
  const one = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] ?? null : value ?? null);
  const funnelReady = !checkinsResult.error && !applicationsResult.error;
  const funnel = summarizeFunnel({
    linkVisits: visits.reduce((sum, row) => sum + row.visits, 0),
    signups,
    checkins: (checkinsResult.data ?? []).map((row) => ({ pnm_id: row.pnm_id, pnms: one(row.pnms as Person["pnms"] | Person["pnms"][]) })),
    applications: (applicationsResult.data ?? []).map((row) => ({ pnm_id: row.pnm_id, status: row.status, pnms: one(row.pnms as Person["pnms"] | Person["pnms"][]) })),
  });
  const people = funnel.stages.slice(1);
  const peak = Math.max(1, ...people.map((stage) => stage.count));
  const bySource = new Map(funnel.sources.map((entry) => [entry.source, entry]));
  const noLink = bySource.get(NO_LINK);

  return (
    <main className="workspace-stack mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow="Recruitment outreach"
        title="Rush links"
        description="Give every flyer, post, and announcement its own link, then see which ones bring people to the site and onto the interest list."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/links" />

      <section aria-labelledby="funnel-title" className="rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6">
        <h2 id="funnel-title" className="text-xl font-semibold text-mecg-navy">Rush funnel this cycle</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          How many people reached each step. {funnel.stages[0].count ? `Rush links brought ${funnel.stages[0].count} visits in the last 120 days.` : "No rush-link visits yet."} Sign-ups are matched to check-ins and applications by email.
        </p>
        {funnelReady ? (
          <ol className="mt-5 flex flex-col gap-3">
            {people.map((stage) => {
              return (
                <li key={stage.key} className="grid grid-cols-[minmax(9rem,14rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="font-medium text-mecg-navy">{stage.label}</span>
                  <span className="h-3 overflow-hidden rounded-full bg-wash" aria-hidden="true">
                    <span className="block h-full rounded-full bg-mecg-blue" style={{ width: `${(stage.count / peak) * 100}%` }} />
                  </span>
                  <strong className="w-12 text-right font-semibold tabular-nums text-mecg-navy">{stage.count}</strong>
                </li>
              );
            })}
          </ol>
        ) : (
          <p role="alert" className="mt-4 text-sm text-mecg-orange-ink">Check-ins or applications could not be loaded, so the funnel is hidden. Reload to try again.</p>
        )}
        <p className="mt-3 text-xs text-muted">People can skip steps: walk-ins check in without joining the list and some apply without coming to an event, so a later step can be larger. The table below follows interest-list sign-ups through each link.</p>
      </section>

      {visitsResult.error ? (
        <p role="alert" className="rounded-xl bg-mecg-orange/15 p-4 text-sm text-mecg-orange-ink inset-ring inset-ring-mecg-orange/30">
          Link visit counts could not be loaded. If this is new, the database update for rush links has not been applied yet. Links still work and sign-ups through them are still recorded.
        </p>
      ) : null}
      <LinkMaker siteUrl={SITE_URL} />

      <section aria-labelledby="link-results-title" className="rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6">
        <h2 id="link-results-title" className="text-xl font-semibold text-mecg-navy">What each link brought in</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Visits count each person once a day per link. Sign-ups are interest-list entries this cycle that arrived through the link; checked in and applied follow those same people. Nothing about visitors is stored.</p>
        {rows.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-semibold">Link tag</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Visits, last 7 days</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Visits, last 120 days</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Interest sign-ups</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Checked in</th>
                  <th scope="col" className="py-2 text-right font-semibold">Applied</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.source} className="border-b border-line">
                    <th scope="row" className="py-3 pr-4 font-semibold text-mecg-navy">{row.source}</th>
                    <td className="py-3 pr-4 text-right tabular-nums">{row.week}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{row.total}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{row.signups}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{funnelReady ? bySource.get(row.source)?.checkedIn ?? 0 : "–"}</td>
                    <td className="py-3 text-right tabular-nums">{funnelReady ? bySource.get(row.source)?.applied ?? 0 : "–"}</td>
                  </tr>
                ))}
                {noLink ? (
                  <tr className="border-b border-line text-muted">
                    <th scope="row" className="py-3 pr-4 font-medium">No link</th>
                    <td className="py-3 pr-4 text-right">–</td>
                    <td className="py-3 pr-4 text-right">–</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{noLink.signups}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{funnelReady ? noLink.checkedIn : "–"}</td>
                    <td className="py-3 text-right tabular-nums">{funnelReady ? noLink.applied : "–"}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-5 rounded-xl border-[1.5px] border-dashed border-line p-6">
            <p className="text-sm font-semibold text-mecg-navy">No link visits yet</p>
            <p className="mt-1 text-sm leading-6 text-muted">Make a link above and put it on a flyer or post. Its first visit shows up here.</p>
          </div>
        )}
      </section>
    </main>
  );
}
