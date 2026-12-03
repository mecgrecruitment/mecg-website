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
  const [visitsResult, signupsResult] = await Promise.all([
    supabase.from("link_visits").select("source,day,visits").gte("day", since),
    supabase.from("interest_signups").select("how_heard").eq("cycle_id", cycleId).ilike("how_heard", "%link:%"),
  ]);
  if (visitsResult.error) throw visitsResult.error;
  if (signupsResult.error) throw signupsResult.error;
  const rows = summarizeLinks(visitsResult.data ?? [], signupsResult.data ?? [], new Date());

  return (
    <main className="workspace-stack mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow="Recruitment outreach"
        title="Rush links"
        description="Give every flyer, post and announcement its own link, then see which ones bring people to the site and onto the interest list."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/links" />

      <LinkMaker siteUrl={SITE_URL} />

      <section aria-labelledby="link-results-title" className="rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6">
        <h2 id="link-results-title" className="text-xl font-semibold text-mecg-navy">What each link brought in</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Visits count each person once a day per link. Sign-ups are interest-list entries this cycle that arrived through the link. Nothing about visitors is stored.</p>
        {rows.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4 font-semibold">Link tag</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Visits, last 7 days</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">Visits, last 120 days</th>
                  <th scope="col" className="py-2 text-right font-semibold">Interest sign-ups</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.source} className="border-b border-line">
                    <th scope="row" className="py-3 pr-4 font-semibold text-mecg-navy">{row.source}</th>
                    <td className="py-3 pr-4 text-right tabular-nums">{row.week}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{row.total}</td>
                    <td className="py-3 text-right tabular-nums">{row.signups}</td>
                  </tr>
                ))}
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
