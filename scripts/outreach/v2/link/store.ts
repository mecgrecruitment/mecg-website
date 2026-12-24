// Private working copy for T3 drafting. Lives outside git, one SQLite file.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { canonical, initialPolicy, type Lead } from "../../../../src/lib/outreach/policy.ts";
import { assess, domainsOf, type Result } from "../../../../src/lib/outreach/targeting.ts";

export class Stop extends Error {}
export function must(value: unknown, message: string): asserts value {
  if (!value) throw new Stop(message);
}
export type Audited = Lead & { result: Result; provenance: Record<string, unknown> };
export type Page = { url: string; title: string; text: string; fetched: string };
export type Draft = {
  personalLine: string;
  lineProof: { url: string; quote: string; date: string };
  projectIdea: string;
  ideaProof: { url: string; quote: string; date: string };
  caseIds: string[];
  earlierCaseIds?: string[][];
  savedAt: string;
};
export type Found = {
  staff: number | null;
  org: string;
  person: Lead["contact"];
  note: string;
  checked: string;
};
export type Store = ReturnType<typeof openStore>;

export function openStore(folder: string, auditPath: string, clock = () => new Date()) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  must((statSync(folder).mode & 0o077) === 0, "The private data folder must be readable by its owner only.");
  const file = join(folder, "outreach-link.db");
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec(`pragma journal_mode=wal; pragma busy_timeout=8000;
    create table if not exists pages(url text primary key,company text not null,round integer not null,state text not null,
      job text,status integer,title text,text text,fetched text);
    create index if not exists by_company on pages(company);
    create index if not exists by_state on pages(state);
    create table if not exists jobs(id text primary key,state text not null,created text not null);
    create table if not exists facts(company text not null,kind text not null,body text not null,at text not null,primary key(company,kind));
    create table if not exists spend(id integer primary key,provider text not null,company text,credits integer not null,why text not null,at text not null);
    create table if not exists config(key text primary key,value text not null);
    create table if not exists lease(name text primary key,owner text not null,until integer not null);`);
  const audit = JSON.parse(readFileSync(auditPath, "utf8")) as { results: Audited[]; review: string[] };
  const rows = new Map(audit.results.map((r) => [r.id, r]));
  const now = () => clock().toISOString();
  const today = () => now().slice(0, 10);

  function fact<T>(company: string, kind: string): T | null {
    const row = db.prepare("select body from facts where company=? and kind=?").get(company, kind);
    return row ? (JSON.parse(String(row.body)) as T) : null;
  }
  function saveFact(company: string, kind: string, body: unknown) {
    db.prepare("insert or replace into facts(company,kind,body,at) values(?,?,?,?)").run(
      company,
      kind,
      JSON.stringify(body),
      now(),
    );
  }
  function config(key: string, value?: string) {
    if (value !== undefined) db.prepare("insert or replace into config values(?,?)").run(key, value);
    const row = db.prepare("select value from config where key=?").get(key);
    return row ? String(row.value) : null;
  }
  // The board keeps this private file. Without a current copy no company can
  // pass the fit gate, so no paid contact lookup can start.
  function register() {
    const path = join(folder, "clients.json");
    if (!existsSync(path)) return null;
    must((statSync(path).mode & 0o077) === 0, "clients.json must be readable by its owner only.");
    const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    const domains = (key: string) => {
      const list = raw[key];
      must(Array.isArray(list), "clients.json needs the lists clients, conversations and campaigns.");
      return new Set(
        list.map((d) => {
          const domain = canonical(String(d));
          must(domain, "clients.json has an entry that is not a domain.");
          return domain;
        }),
      );
    };
    must(/^\d{4}-\d\d-\d\d$/.test(String(raw.date)), "clients.json needs a date (YYYY-MM-DD).");
    return {
      date: String(raw.date),
      clients: domains("clients"),
      conversations: domains("conversations"),
      campaigns: domains("campaigns"),
    };
  }
  function company(id: string): Audited {
    const base = rows.get(id);
    must(base, "Unknown company ID.");
    const fit = fact<Partial<Lead["research"]>>(id, "fit");
    const draft = fact<Draft>(id, "draft");
    const found = fact<Found>(id, "contact");
    const lead: Audited = {
      ...base,
      research: { ...base.research, ...fit },
      choices: { ...base.choices },
      contact: found?.person ?? null,
    };
    if (found && found.staff !== null)
      lead.organization = {
        id: found.org,
        domain: base.domain,
        staff: found.staff,
        checked: found.checked,
        outcome: found.note,
      };
    if (draft) {
      lead.research.projectIdea = draft.projectIdea;
      Object.assign(lead.choices, {
        personalLine: draft.personalLine,
        lineProof: draft.lineProof,
        ideaProof: draft.ideaProof,
        caseIds: draft.caseIds,
      });
    }
    const list = register();
    if (list) {
      const own = domainsOf(lead);
      const hit = (set: Set<string>) => own.some((d) => set.has(d));
      lead.research.client ||= hit(list.clients);
      lead.research.openConversation ||= hit(list.conversations);
      lead.research.otherCampaign ||= hit(list.campaigns);
      lead.research.ledgerCheckedOn = list.date;
    }
    lead.result = assess(lead, today(), initialPolicy);
    return lead;
  }
  const spent = (provider: string) =>
    Number(db.prepare("select coalesce(sum(credits),0) n from spend where provider=?").get(provider)!.n);
  function spend(provider: string, credits: number, why: string, id: string | null = null) {
    db.prepare("insert into spend(provider,company,credits,why,at) values(?,?,?,?,?)").run(
      provider,
      id,
      credits,
      why,
      now(),
    );
  }
  const pages = (id: string) =>
    db
      .prepare("select url,title,text,fetched from pages where company=? and state='done' order by round,url")
      .all(id) as unknown as Page[];
  // One process at a time, across every open T3 thread.
  function acquire(name: string, owner: string, seconds = 90) {
    const time = +clock();
    return (
      db
        .prepare(
          "insert into lease values(?,?,?) on conflict(name) do update set owner=excluded.owner,until=excluded.until where lease.owner=excluded.owner or lease.until<?",
        )
        .run(name, owner, time + seconds * 1000, time).changes === 1
    );
  }
  const release = (name: string, owner: string) =>
    db.prepare("delete from lease where name=? and owner=?").run(name, owner);
  return {
    db,
    folder,
    rows,
    review: audit.review,
    fact,
    saveFact,
    config,
    register,
    company,
    spent,
    spend,
    pages,
    acquire,
    release,
    now,
    today,
    clock,
  };
}
