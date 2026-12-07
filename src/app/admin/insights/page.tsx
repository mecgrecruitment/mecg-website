// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireBoard } from "@/lib/auth";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { createClient } from "@/lib/supabase/server";
import { screeningRpc } from "@/lib/screening-rpc";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import { BarList, DailyChart, Heatmap, Stat } from "./charts";
import { formatVital, RANGES, rangeStart, readInsights, vitalRating } from "./model";

export const metadata: Metadata = { title: "Site insights" };

function Panel({ title, description, children, wide = false }: { title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="text-lg font-semibold text-mecg-navy">{title}</h2>
      {description ? <p className="mt-1 text-sm leading-6 text-muted">{description}</p> : null}
      {children}
    </section>
  );
}

export default async function SiteInsightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireBoard();
  const cycleId = await selectWorkspaceCycle(user.memberships, "WORKSPACE_ACCESS");
  if (!cycleId) redirect("/member");
  const params = await searchParams;
  const range = RANGES.find((option) => option.key === params.range) ?? RANGES[1];
  const since = rangeStart(range.days);
  const supabase = await createClient();
  const { data, error } = await screeningRpc<unknown>(supabase, "site_insights", { p_since: since });
  if (error) console.error("site_insights failed", error);
  const insights = readInsights(data);
  const { totals } = insights;
  const funnelPeak = Math.max(1, insights.funnel.visited);

  return (
    <main className="workspace-stack mx-auto flex max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow="Website"
        title="Site insights"
        description="Everything visitors do on the site: where they come from, what they read, how long they stay, what they click and how fast each page loads. Visitors are anonymous."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/insights" />

      <nav aria-label="Date range" className="flex flex-wrap items-center gap-2">
        {RANGES.map((option) => (
          <Link key={option.key} href={withWorkspaceCycle(`/admin/insights?range=${option.key}`, cycleId)}
            aria-current={option.key === range.key ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm font-semibold inset-ring ${option.key === range.key ? "bg-mecg-navy text-white inset-ring-mecg-navy" : "bg-white text-mecg-navy inset-ring-line hover:bg-wash"}`}>
            {option.label}
          </Link>
        ))}
        <span className="ml-auto flex items-center gap-2 text-sm text-mecg-navy">
          <span className="inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          <strong className="tabular-nums">{insights.live.visitors}</strong> on the site in the last 5 minutes
        </span>
      </nav>

      {error ? (
        <p role="alert" className="rounded-xl bg-mecg-orange/15 p-4 text-sm text-mecg-orange-ink inset-ring inset-ring-mecg-orange/30">
          Insights could not be loaded. If this is new, the database update for site insights has not been applied yet. Reload to try again.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Visitors" value={totals.visitors.toLocaleString()} hint={`${totals.newVisitors.toLocaleString()} new`} />
        <Stat label="Visits" value={totals.sessions.toLocaleString()} hint={`${totals.pagesPerSession} pages per visit`} />
        <Stat label="Page views" value={totals.pageviews.toLocaleString()} />
        <Stat label="Time per visit" value={formatDuration(totals.avgSessionSeconds)} hint="Active time only" />
        <Stat label="Bounce rate" value={`${totals.bounceRate}%`} hint="One page, under 10 seconds" />
        <Stat label="Average scroll" value={`${totals.avgScroll}%`} hint="How far down a page people get" />
        <Stat label="Clicks" value={totals.clicks.toLocaleString()} hint={`${totals.rageClicks} rage clicks`} />
        <Stat label="Errors" value={totals.errors.toLocaleString()} hint="Script errors in visitors' browsers" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Traffic by day" description={`${range.label}, Detroit time. Hover a day for its numbers.`} wide>
          <DailyChart days={insights.daily} />
        </Panel>

        <Panel title="Rush funnel" description="Distinct visitors who reached each step in this range.">
          <ol className="mt-4 flex flex-col gap-3">
            {[
              ["Visited the site", insights.funnel.visited],
              ["Opened Join", insights.funnel.join],
              ["Opened the application", insights.funnel.apply],
              ["Started typing", insights.funnel.started],
              ["Submitted", insights.funnel.submitted],
            ].map(([label, count]) => (
              <li key={label} className="grid grid-cols-[minmax(8rem,12rem)_1fr_auto] items-center gap-3 text-sm">
                <span className="font-medium text-mecg-navy">{label}</span>
                <span className="h-3 overflow-hidden rounded-full bg-wash" aria-hidden="true">
                  <span className="block h-full rounded-full bg-mecg-blue" style={{ width: `${(Number(count) / funnelPeak) * 100}%` }} />
                </span>
                <strong className="w-20 text-right font-semibold tabular-nums text-mecg-navy">
                  {Number(count)}<span className="ml-1 font-normal text-muted">{insights.funnel.visited ? `${Math.round((Number(count) / funnelPeak) * 100)}%` : ""}</span>
                </strong>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="When people visit" description="Page views by weekday and hour.">
          <Heatmap cells={insights.heatmap} />
        </Panel>

        <Panel title="Pages" description="Views, distinct visitors, active seconds, scroll depth and how often the page ends a visit." wide>
          {insights.pages.length ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    {["Page", "Views", "Visitors", "Avg time", "Avg scroll", "Entries", "Exits", "Exit rate"].map((heading, index) => (
                      <th key={heading} scope="col" className={`py-2 pr-4 font-semibold ${index ? "text-right" : ""}`}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {insights.pages.map((row) => (
                    <tr key={row.path} className="border-b border-line">
                      <th scope="row" className="max-w-[18rem] truncate py-2 pr-4 font-semibold text-mecg-navy">{row.path}</th>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.views}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.visitors}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{formatDuration(row.avgSeconds)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.avgScroll === null ? "–" : `${row.avgScroll}%`}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.entries}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.exits}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.exitRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="mt-4 text-sm text-muted">No page views in this range yet.</p>}
        </Panel>

        <Panel title="Where visitors come from" description="The site that linked to the first page of each visit.">
          <BarList rows={insights.referrers.map((row) => ({ name: row.name, value: row.visitors, detail: `${row.sessions} visits` }))} />
        </Panel>
        <Panel title="Campaigns and rush links" description="Rush link tags (?from=) and UTM tags on the first page of each visit.">
          <BarList rows={insights.campaigns.map((row) => ({ name: row.name, value: row.visitors, detail: `${row.sessions} visits` }))} empty="No tagged visits yet. Make tagged links on the Rush links page." />
        </Panel>

        <Panel title="Next page" description="The most common moves from one page to another within a visit." wide>
          <BarList rows={insights.flows.map((row) => ({ name: `${row.from} → ${row.to}`, value: row.count }))} empty="No multi-page visits yet." />
        </Panel>

        <Panel title="What people click" description="Links show their destination. Buttons on public pages show their text; signed-in areas record only the destination or a tracking name.">
          <BarList rows={insights.clicks.map((row) => ({ name: `${row.label ?? row.name} · ${row.path}`, value: row.count, detail: `${row.visitors} people` }))} empty="No clicks yet." />
        </Panel>
        <Panel title="Events" description="Named steps such as form-start, form-submit, apply-submit and rage-click (three fast clicks on the same thing, a sign of frustration).">
          <BarList rows={insights.events.map((row) => ({ name: row.name, value: row.count, detail: `${row.visitors} people` }))} empty="No events yet." />
        </Panel>

        <Panel title="Countries">
          <BarList rows={insights.countries.map((row) => ({ name: countryName(row.name), value: row.visitors }))} />
        </Panel>
        <Panel title="Cities">
          <BarList rows={insights.cities.map((row) => ({ name: row.name, value: row.visitors }))} />
        </Panel>
        <Panel title="Devices">
          <BarList rows={insights.devices.map((row) => ({ name: capitalize(row.name), value: row.visitors }))} />
        </Panel>
        <Panel title="Screen sizes" description="Browser window width.">
          <BarList rows={insights.screens.map((row) => ({ name: row.name, value: row.visitors }))} />
        </Panel>
        <Panel title="Browsers and apps" description="Instagram, LinkedIn and others mean the link was opened inside that app.">
          <BarList rows={insights.browsers.map((row) => ({ name: row.name, value: row.visitors }))} />
        </Panel>
        <Panel title="Operating systems">
          <BarList rows={insights.os.map((row) => ({ name: row.name, value: row.visitors }))} />
        </Panel>
        <Panel title="Languages">
          <BarList rows={insights.languages.map((row) => ({ name: row.name, value: row.visitors }))} />
        </Panel>
        <Panel title="On the site right now" description="Pages open in the last 5 minutes.">
          <BarList rows={insights.live.pages.map((row) => ({ name: row.path, value: row.visitors }))} empty="Nobody right now." />
        </Panel>

        <Panel title="Page speed" description="Core Web Vitals from real visits, at the 75th percentile (three in four visits were this fast or faster)." wide>
          {insights.vitals.length ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
                {["LCP", "INP", "CLS", "FCP", "TTFB"].map((name) => {
                  const vital = insights.vitals.find((row) => row.name === name);
                  const rating = vital ? vitalRating(name, vital.p75) : null;
                  return (
                    <div key={name} className="rounded-lg bg-wash p-3">
                      <p className="text-xs font-semibold text-muted">{VITAL_NAMES[name]}</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-mecg-navy">{vital ? formatVital(name, vital.p75) : "–"}</p>
                      <p className="mt-1 text-xs text-muted">{rating ? `${RATING_LABELS[rating]} · ${vital!.goodShare}% of visits good` : "No samples yet"}</p>
                    </div>
                  );
                })}
              </div>
              {insights.vitalsByPage.length ? (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-left text-sm">
                    <thead className="text-xs text-muted">
                      <tr className="border-b border-line">
                        {["Page", "Largest paint", "Response to taps", "Layout shift", "Server response"].map((heading, index) => (
                          <th key={heading} scope="col" className={`py-2 pr-4 font-semibold ${index ? "text-right" : ""}`}>{heading}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {insights.vitalsByPage.map((row) => (
                        <tr key={row.path} className="border-b border-line">
                          <th scope="row" className="py-2 pr-4 font-semibold text-mecg-navy">{row.path}</th>
                          <td className="py-2 pr-4 text-right tabular-nums">{formatVital("LCP", row.lcp)}</td>
                          <td className="py-2 pr-4 text-right tabular-nums">{formatVital("INP", row.inp)}</td>
                          <td className="py-2 pr-4 text-right tabular-nums">{formatVital("CLS", row.cls)}</td>
                          <td className="py-2 pr-4 text-right tabular-nums">{formatVital("TTFB", row.ttfb)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : <p className="mt-4 text-sm text-muted">No speed samples yet.</p>}
        </Panel>

        <Panel title="Errors in visitors' browsers" description="Script errors and failed promises, grouped by message and page." wide>
          <BarList rows={insights.errors.map((row) => ({ name: `${row.message ?? "Unknown error"} · ${row.path}`, value: row.count }))} empty="No errors recorded. Good." />
        </Panel>

        <Panel title="Latest activity" description="The 50 most recent views, clicks, events and errors." wide>
          {insights.recent.length ? (
            <ol className="mt-4 flex flex-col divide-y divide-line text-sm">
              {insights.recent.map((row, index) => (
                <li key={`${row.at}-${index}`} className="grid grid-cols-[6.5rem_5rem_1fr] gap-3 py-2 sm:grid-cols-[6.5rem_5rem_1fr_14rem]">
                  <span className="tabular-nums text-muted">{new Date(row.at).toLocaleTimeString("en-US", { timeZone: "America/Detroit", hour: "numeric", minute: "2-digit", second: "2-digit" })}</span>
                  <span className="font-semibold text-mecg-navy">{row.kind === "pageview" ? "View" : capitalize(row.kind)}</span>
                  <span className="truncate text-mecg-navy">{row.path}{row.name ? ` · ${row.label ?? row.name}` : ""}</span>
                  <span className="hidden truncate text-muted sm:block">{[row.city, row.country].filter(Boolean).join(", ")} · {row.device} · {row.browser}</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-4 text-sm text-muted">Nothing yet.</p>}
        </Panel>
      </div>
    </main>
  );
}

const VITAL_NAMES: Record<string, string> = {
  LCP: "Largest paint (LCP)", INP: "Response to taps (INP)", CLS: "Layout shift (CLS)", FCP: "First paint (FCP)", TTFB: "Server response (TTFB)",
};
const RATING_LABELS = { good: "Good", "needs-improvement": "Needs work", poor: "Poor" } as const;

function formatDuration(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return "–";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

function capitalize(value: string | null) {
  return value ? value[0]!.toUpperCase() + value.slice(1) : "Unknown";
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(code: string) {
  try {
    return code === "??" ? "Unknown" : regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}
