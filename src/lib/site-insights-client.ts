// Browser side of site insights: a small queue that batches events to /api/insights/collect.
// Anyone can call trackEvent("apply-start") to count a named step; the tracker component in the
// root layout handles views, time on page, scroll depth, clicks, vitals and errors.

type QueuedEvent = Record<string, unknown> & { kind: string; path: string; pageId: string };

const VISITOR_KEY = "mecg-insights-visitor";
const SESSION_KEY = "mecg-insights-session";
const SESSION_IDLE_MS = 30 * 60 * 1000;
const ENDPOINT = "/api/insights/collect";

const queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let current: { pageId: string; path: string } | null = null;
let ids: { visitorId: string; sessionId: string; isNewVisitor: boolean } | null = null;
let lastSeen = 0;

export function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));
}

function storageGet(storage: () => Storage, key: string) {
  try { return storage().getItem(key); } catch { return null; }
}
function storageSet(storage: () => Storage, key: string, value: string) {
  try { storage().setItem(key, value); } catch { /* private mode */ }
}

/** Visitor id lasts in localStorage; a session ends after 30 idle minutes. */
export function identity() {
  const now = Date.now();
  if (!ids) {
    const stored = storageGet(() => window.localStorage, VISITOR_KEY);
    const visitorId = stored ?? newId();
    if (!stored) storageSet(() => window.localStorage, VISITOR_KEY, visitorId);
    ids = { visitorId, sessionId: "", isNewVisitor: !stored };
  }
  // sessionStorage keeps the session across reloads; memory covers browsers that refuse storage.
  const [storedSession, storedSeen] = (storageGet(() => window.sessionStorage, SESSION_KEY) ?? "").split("|");
  const sessionId = storedSession || ids.sessionId;
  const seen = storedSession ? Number(storedSeen) : lastSeen;
  ids.sessionId = sessionId && now - seen < SESSION_IDLE_MS ? sessionId : newId();
  lastSeen = now;
  storageSet(() => window.sessionStorage, SESSION_KEY, `${ids.sessionId}|${now}`);
  return ids;
}

export function setCurrentPage(page: { pageId: string; path: string } | null) {
  current = page;
}

export function enqueue(event: QueuedEvent) {
  if (typeof window === "undefined" || navigator.webdriver) return;
  queue.push(event);
  if (queue.length >= 20) flush();
  else if (!timer) timer = setTimeout(() => flush(), 4000);
}

export function flush(useBeacon = false) {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return;
  const { visitorId, sessionId } = identity();
  while (queue.length) {
    const events = queue.splice(0, 40);
    const body = JSON.stringify({ visitorId, sessionId, events });
    if (useBeacon && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) continue;
    void fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
}

/** Counts a named step, such as "apply-start", against the page the visitor is on. */
export function trackEvent(name: string, label?: string, value?: number) {
  if (!current) return;
  enqueue({ kind: "event", path: current.path, pageId: current.pageId, name, label, value });
}
