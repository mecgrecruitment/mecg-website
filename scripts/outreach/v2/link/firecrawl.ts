// Public company pages through the club's Firecrawl account. One credit per
// page: the home page, then at most two more from the same site.
import { canonical } from "../../../../src/lib/outreach/policy.ts";
import { must, Stop, type Store } from "./store.ts";

const root = "https://api.firecrawl.dev/v2";
const batch = 100;
const flying = 4;
export type Fetcher = typeof fetch;
// Firecrawl answered no. Nothing started, so the pages can be queued again.
export class Refusal extends Stop {}
type Doc = {
  markdown?: string;
  links?: string[];
  metadata?: { sourceURL?: string; url?: string; statusCode?: number; title?: string | string[] };
};
export function firecrawl(key: string, fetcher: Fetcher = fetch) {
  async function call(method: string, path: string, body?: unknown) {
    must(path.startsWith("/") && !path.includes(".."), "Invalid Firecrawl path.");
    let response: Response;
    try {
      response = await fetcher(root + path, {
        method,
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(40000),
      });
    } catch {
      throw new Stop("Firecrawl was unreachable.");
    }
    // A server error can follow an accepted batch, so only a 4xx is a refusal.
    if (response.status >= 500) throw new Stop("Firecrawl returned status " + response.status + ".");
    if (!response.ok)
      throw new Refusal(
        response.status === 401 || response.status === 403
          ? "Firecrawl refused the key."
          : response.status === 402
            ? "The Firecrawl account is out of credits."
            : response.status === 429
              ? "Firecrawl rate limit reached. Continue in a minute."
              : "Firecrawl returned status " + response.status + ".",
      );
    return (await response.json()) as Record<string, unknown>;
  }
  return {
    credits: async () => {
      const { data } = (await call("GET", "/team/credit-usage")) as {
        data?: { remainingCredits?: number; planCredits?: number };
      };
      return { remaining: data?.remainingCredits ?? null, plan: data?.planCredits ?? null };
    },
    start: async (urls: string[]) => {
      const r = await call("POST", "/batch/scrape", {
        urls,
        formats: ["markdown", "links"],
        onlyMainContent: true,
        ignoreInvalidURLs: true,
        parsers: [],
      });
      must(r.success === true && typeof r.id === "string", "Firecrawl did not accept the batch.");
      return { id: r.id, invalid: (r.invalidURLs as string[] | null) ?? [] };
    },
    read: async (id: string) => {
      const docs: Doc[] = [];
      let path: string | null = "/batch/scrape/" + encodeURIComponent(id);
      let status = "";
      for (let n = 0; path && n < 60; n++) {
        const r = await call("GET", path);
        status = String(r.status);
        if (status !== "completed" && status !== "failed" && status !== "cancelled")
          return { status, docs: [] };
        docs.push(...((r.data as Doc[]) ?? []));
        const next: string | null = typeof r.next === "string" ? r.next : null;
        must(!next || next.startsWith(root + "/batch/scrape/"), "Unexpected Firecrawl page link.");
        path = next ? next.slice(root.length) : null;
      }
      return { status, docs };
    },
  };
}
export type Firecrawl = ReturnType<typeof firecrawl>;

const wanted: [RegExp, number][] = [
  [/\/(news|newsroom|press|press-releases|media)\/?$/i, 6],
  [/\/(blog|updates|changelog|whats-new|insights)\/?$/i, 5],
  [/\/(products?|platform|solutions|services|what-we-do|capabilities|technology)\/?$/i, 4],
  [/\/(careers|jobs|join-us|open-positions)\/?$/i, 3],
  [/\/(about|about-us|company)\/?$/i, 2],
];
export function pickLinks(links: string[], domain: string, limit = 2) {
  const seen = new Map<number, string>();
  for (const raw of links) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    const host = canonical(url.hostname);
    if (!["http:", "https:"].includes(url.protocol) || !(host === domain || host.endsWith("." + domain)))
      continue;
    const score = wanted.find(([pattern]) => pattern.test(url.pathname))?.[1];
    url.search = url.hash = "";
    if (score && !seen.has(score)) seen.set(score, url.href);
  }
  return [...seen]
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, url]) => url);
}
export const scopes = ["review", "active", "parked", "nonprofits"] as const;
export type Scope = (typeof scopes)[number];
export function inScope(store: Store, scope: Scope) {
  const first = new Set(store.review);
  return [...store.rows.values()].filter((r) => {
    if (!r.research.website || r.suppressed || r.result.tier === "X") return false;
    if (scope === "nonprofits") return r.result.tier === "Community";
    if (r.result.tier !== "H") return false;
    if (scope === "review") return first.has(r.id);
    return scope === "parked" ? r.research.pausedPool : !r.research.pausedPool;
  });
}
const same = (a: string, b: string) =>
  a.replace(/\/+$/, "").toLowerCase() === b.replace(/\/+$/, "").toLowerCase();

export function queue(store: Store, scope: Scope, limit: number) {
  const add = store.db.prepare("insert or ignore into pages(url,company,round,state) values(?,?,1,'queued')");
  const has = store.db.prepare("select 1 from pages where company=? limit 1");
  let count = 0;
  for (const r of inScope(store, scope)) {
    if (count >= limit) break;
    if (!has.get(r.id) && add.run(r.research.website, r.id).changes) count++;
  }
  return count;
}
// Move the whole collection forward one step. Safe to repeat or interrupt:
// every job and page state is on disk before the next request.
export async function advance(store: Store, api: Firecrawl, cap: number) {
  const { db } = store;
  const jobs = db
    .prepare("select id from jobs where state='open'")
    .all()
    .map((j) => String(j.id));
  for (const id of jobs) {
    const { status, docs } = await api.read(id);
    if (!["completed", "failed", "cancelled"].includes(status)) continue;
    const mine = db.prepare("select url,company,round from pages where job=? and state='sent'").all(id) as {
      url: string;
      company: string;
      round: number;
    }[];
    db.exec("begin immediate");
    try {
      let charged = 0;
      for (const page of mine) {
        const doc = docs.find((d) => same(d.metadata?.sourceURL ?? "", page.url));
        const code = doc?.metadata?.statusCode ?? null;
        if (doc && ![401, 403, 429].includes(code ?? 0)) charged++;
        const text = (doc?.markdown ?? "").slice(0, 60000);
        const good = !!doc && code !== null && code < 400 && text.trim().length > 80;
        const title = doc?.metadata?.title;
        db.prepare("update pages set state=?,status=?,title=?,text=?,fetched=? where url=?").run(
          good ? "done" : "failed",
          code,
          (Array.isArray(title) ? title[0] : title) ?? "",
          good ? text : "",
          store.now(),
          page.url,
        );
        if (good && page.round === 1)
          for (const url of pickLinks(doc.links ?? [], store.rows.get(page.company)!.domain))
            db.prepare("insert or ignore into pages(url,company,round,state) values(?,?,2,'queued')").run(
              url,
              page.company,
            );
      }
      store.spend("firecrawl", charged, "batch " + id);
      db.prepare("update jobs set state=? where id=?").run(status, id);
      db.exec("commit");
    } catch (error) {
      db.exec("rollback");
      throw error;
    }
  }
  let stopped = "";
  for (;;) {
    const open = Number(db.prepare("select count(*) n from jobs where state='open'").get()!.n);
    if (open >= flying) break;
    const reserved = Number(db.prepare("select count(*) n from pages where state='sent'").get()!.n);
    const room = cap - store.spent("firecrawl") - reserved;
    const next = db
      .prepare("select url from pages where state='queued' order by round,rowid limit ?")
      .all(Math.max(0, Math.min(batch, room)))
      .map((p) => String(p.url));
    if (!next.length) {
      if (room <= 0 && db.prepare("select 1 from pages where state='queued'").get())
        stopped = "The Firecrawl credit cap of " + cap + " is reached.";
      break;
    }
    // Mark first. If the answer is lost, the pages stay reserved instead of
    // being bought twice.
    const mark = db.prepare("update pages set state='sent',job='pending' where url=?");
    db.exec("begin immediate");
    next.forEach((u) => mark.run(u));
    db.exec("commit");
    let started: Awaited<ReturnType<Firecrawl["start"]>>;
    try {
      started = await api.start(next);
    } catch (error) {
      if (error instanceof Refusal)
        db.exec("update pages set state='queued',job=null where state='sent' and job='pending'");
      throw error;
    }
    const { id, invalid } = started;
    db.exec("begin immediate");
    db.prepare("insert into jobs values(?,'open',?)").run(id, store.now());
    const own = db.prepare("update pages set job=? where url=? and job='pending'");
    const bad = db.prepare("update pages set state='failed',job=? where url=?");
    next.forEach((u) => (invalid.includes(u) ? bad : own).run(id, u));
    db.exec("commit");
  }
  return { ...progress(store), stopped };
}
export function progress(store: Store) {
  const count = Object.fromEntries(
    store.db
      .prepare("select state,count(*) n from pages group by state")
      .all()
      .map((r) => [r.state, Number(r.n)]),
  ) as Record<string, number>;
  return {
    companiesWithPages: Number(
      store.db.prepare("select count(distinct company) n from pages where state='done'").get()!.n,
    ),
    pagesSaved: count.done ?? 0,
    pagesFailed: count.failed ?? 0,
    pagesWaiting: count.queued ?? 0,
    pagesInProgress: count.sent ?? 0,
    creditsUsed: store.spent("firecrawl"),
  };
}
