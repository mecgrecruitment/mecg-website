// Site insights: shared rules for what the browser may report and how the collector cleans it.
// Nothing personal is accepted: ids are random UUIDs the browser makes, paths have record ids
// replaced with ":id" and query strings removed, and labels are short and trimmed.

export const SITE_EVENT_KINDS = ["pageview", "engage", "click", "vital", "event", "error"] as const;
export type SiteEventKind = (typeof SITE_EVENT_KINDS)[number];
export const MAX_EVENTS_PER_BATCH = 40;
export const MAX_BATCH_BYTES = 32 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{3,}|[0-9a-f]{16,}|(?=[^/]*\d)[A-Za-z0-9_]{20,})$/i;
const NAME = /^[a-z0-9][a-z0-9:_.-]{0,79}$/i;

/** "/admin/applications/3f2a…?tab=x" becomes "/admin/applications/:id". */
export function normalizePath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const path = value.split(/[?#]/, 1)[0]!
    .split("/")
    .map((segment) => (ID_SEGMENT.test(segment) ? ":id" : segment))
    .join("/")
    .replace(/\/+$/, "") || "/";
  return path.length <= 300 ? path : path.slice(0, 300);
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function int(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Host of an external referrer, or null for none, our own site or anything unparsable. */
export function referrerHost(value: unknown, ownHost: string | null): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const host = new URL(value).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || (ownHost && host === ownHost.replace(/^www\./, "").toLowerCase())) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export type ClientInfo = { device: "desktop" | "mobile" | "tablet"; browser: string; os: string };

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|vercel-screenshot|facebookexternalhit|embedly|quora link|whatsapp|discordbot|telegrambot|python-requests|curl|wget|node-fetch|axios|go-http/i;

export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}

/** A small user-agent read: enough for device, browser and OS charts, no fingerprinting. */
export function parseUserAgent(ua: string): ClientInfo {
  const tablet = /ipad|tablet|(android(?!.*mobile))/i.test(ua);
  const mobile = !tablet && /mobi|iphone|ipod|android/i.test(ua);
  const browser = /edg\//i.test(ua) ? "Edge"
    : /opr\/|opera/i.test(ua) ? "Opera"
    : /samsungbrowser/i.test(ua) ? "Samsung Internet"
    : /instagram/i.test(ua) ? "Instagram"
    : /fban|fbav/i.test(ua) ? "Facebook"
    : /linkedinapp/i.test(ua) ? "LinkedIn"
    : /snapchat/i.test(ua) ? "Snapchat"
    : /tiktok|musical_ly|bytedance/i.test(ua) ? "TikTok"
    : /firefox|fxios/i.test(ua) ? "Firefox"
    : /crios|chrome|chromium/i.test(ua) ? "Chrome"
    : /safari/i.test(ua) ? "Safari"
    : "Other";
  const os = /iphone|ipad|ipod/i.test(ua) ? "iOS"
    : /android/i.test(ua) ? "Android"
    : /windows/i.test(ua) ? "Windows"
    : /mac os x|macintosh/i.test(ua) ? "macOS"
    : /cros/i.test(ua) ? "ChromeOS"
    : /linux/i.test(ua) ? "Linux"
    : "Other";
  return { device: tablet ? "tablet" : mobile ? "mobile" : "desktop", browser, os };
}

export type RawBatch = { visitorId: string; sessionId: string; events: unknown[] };

export function readBatch(value: unknown): RawBatch | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (!isUuid(body.visitorId) || !isUuid(body.sessionId) || !Array.isArray(body.events)) return null;
  if (!body.events.length || body.events.length > MAX_EVENTS_PER_BATCH) return null;
  return { visitorId: body.visitorId.toLowerCase(), sessionId: body.sessionId.toLowerCase(), events: body.events };
}

export type RequestContext = ClientInfo & { country: string | null; region: string | null; city: string | null; ownHost: string | null };

/** One browser event, checked and flattened into a site_events row. Unknown shapes return null. */
export function toSiteEventRow(raw: unknown, batch: RawBatch, context: RequestContext) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const event = raw as Record<string, unknown>;
  const kind = SITE_EVENT_KINDS.find((candidate) => candidate === event.kind);
  const path = normalizePath(event.path);
  if (!kind || !path || !isUuid(event.pageId)) return null;
  const name = typeof event.name === "string" && NAME.test(event.name) ? event.name : null;
  if ((kind === "vital" || kind === "event" || kind === "click") && !name) return null;
  const pageview = kind === "pageview";
  return {
    kind,
    visitor_id: batch.visitorId,
    session_id: batch.sessionId,
    page_id: (event.pageId as string).toLowerCase(),
    path,
    name,
    label: text(event.label, 200),
    value: typeof event.value === "number" && Number.isFinite(event.value) ? event.value : null,
    referrer_host: pageview ? referrerHost(event.referrer, context.ownHost) : null,
    source: pageview ? text(event.source, 48)?.toLowerCase() ?? null : null,
    utm_source: pageview ? text(event.utmSource, 80) : null,
    utm_medium: pageview ? text(event.utmMedium, 80) : null,
    utm_campaign: pageview ? text(event.utmCampaign, 80) : null,
    device: context.device,
    browser: context.browser,
    os: context.os,
    country: context.country,
    region: context.region,
    city: context.city,
    screen_w: int(event.screenW, 0, 20000),
    viewport_w: int(event.viewportW, 0, 20000),
    language: text(event.language, 16),
    timezone: text(event.timezone, 64),
    is_new_visitor: pageview && typeof event.isNewVisitor === "boolean" ? event.isNewVisitor : null,
    engaged_ms: kind === "engage" ? int(event.engagedMs, 0, 86_400_000) : null,
    scroll_pct: kind === "engage" ? int(event.scrollPct, 0, 100) : null,
  };
}

/** Vercel's geo headers; the city arrives URL-encoded. */
export function geoFromHeaders(headers: Headers) {
  const decode = (value: string | null, max: number) => {
    if (!value) return null;
    try {
      return text(decodeURIComponent(value), max);
    } catch {
      return text(value, max);
    }
  };
  const country = headers.get("x-vercel-ip-country");
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    region: decode(headers.get("x-vercel-ip-country-region"), 64),
    city: decode(headers.get("x-vercel-ip-city"), 80),
  };
}
