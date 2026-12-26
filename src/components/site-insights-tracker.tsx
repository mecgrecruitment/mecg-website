"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { normalizeLinkSource } from "@/lib/link-source";
import { normalizePath } from "@/lib/site-insights";
import { enqueue, flush, identity, newId, setCurrentPage } from "@/lib/site-insights-client";

// First-party site insights for every page: views, engaged time, scroll depth, clicks, rage clicks,
// Core Web Vitals and client errors. Signed-in areas never record button or link text, only the
// destination path or an explicit data-track name, so names on admin screens stay out of the data.
const PRIVATE_AREAS = /^\/(admin|member|applicant|apply)(\/|$)/;
const ACTIVE_WINDOW_MS = 30_000;
const MAX_ERRORS_PER_PAGE = 10;

type Page = { pageId: string; path: string; engagedMs: number; scrollPct: number; lastActive: number; errors: number; formsStarted: Set<string>; reported?: string };
let page: Page | null = null;

function scrollPct() {
  const doc = document.documentElement;
  const total = doc.scrollHeight;
  if (!total) return 0;
  return Math.min(100, Math.round(((window.scrollY + window.innerHeight) / total) * 100));
}

// Leaving a page fires both visibilitychange and pagehide, so a report identical to this page's
// last one is skipped. Any new engaged time or scroll depth still sends.
function reportEngagement() {
  if (!page) return;
  const report = `${page.engagedMs}|${page.scrollPct}`;
  if (report === page.reported) return;
  page.reported = report;
  enqueue({ kind: "engage", path: page.path, pageId: page.pageId, engagedMs: page.engagedMs, scrollPct: page.scrollPct });
}

function clickLabel(target: Element, path: string): { name: string; label: string | null } | null {
  const element = target.closest<HTMLElement>("[data-track], a[href], button, [role='button'], summary");
  if (!element) return null;
  const tracked = element.dataset.track;
  if (tracked) return { name: tracked.slice(0, 80).replace(/[^a-z0-9:_.-]/gi, "-"), label: null };
  const isPrivate = PRIVATE_AREAS.test(path);
  if (element instanceof HTMLAnchorElement) {
    const url = new URL(element.href, window.location.href);
    if (url.protocol === "mailto:" || url.protocol === "tel:") return { name: url.protocol.replace(":", ""), label: null };
    if (url.origin !== window.location.origin) return { name: "outbound", label: url.hostname + normalizeOutboundPath(url.pathname) };
    return { name: "link", label: normalizePath(url.pathname) };
  }
  if (isPrivate) return { name: "button", label: null };
  const text = (element.getAttribute("aria-label") || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return { name: "button", label: text || null };
}

function normalizeOutboundPath(pathname: string) {
  return pathname === "/" ? "" : (normalizePath(pathname) ?? "");
}

function reportVital(metric: { name: string; value: number; rating?: string }) {
  if (!page) return;
  enqueue({ kind: "vital", path: page.path, pageId: page.pageId, name: metric.name, value: metric.value, label: metric.rating ?? null });
}

export default function SiteInsightsTracker() {
  const pathname = usePathname();
  useReportWebVitals(reportVital);

  // One pageview per route; the previous page reports its time and scroll as it is left.
  useEffect(() => {
    const path = normalizePath(pathname);
    if (!path) return;
    reportEngagement();
    const first = page === null;
    const { isNewVisitor } = identity();
    page = { pageId: newId(), path, engagedMs: 0, scrollPct: scrollPct(), lastActive: Date.now(), errors: 0, formsStarted: new Set() };
    setCurrentPage(page);
    const params = new URLSearchParams(window.location.search);
    enqueue({
      kind: "pageview",
      path,
      pageId: page.pageId,
      referrer: first ? document.referrer : null,
      source: normalizeLinkSource(params.get("from")),
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
      screenW: window.screen?.width,
      viewportW: window.innerWidth,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      isNewVisitor,
    });
  }, [pathname]);

  // Engaged time counts only while the tab is visible and the visitor moved, typed or scrolled
  // within the last 30 seconds, so a tab left open overnight doesn't read as eight hours of reading.
  useEffect(() => {
    const active = () => { if (page) page.lastActive = Date.now(); };
    const onScroll = () => {
      active();
      if (page) page.scrollPct = Math.max(page.scrollPct, scrollPct());
    };
    const tick = window.setInterval(() => {
      if (page && document.visibilityState === "visible" && Date.now() - page.lastActive < ACTIVE_WINDOW_MS) page.engagedMs += 1000;
    }, 1000);
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      reportEngagement();
      flush(true);
    };
    const onPageHide = () => { reportEngagement(); flush(true); };

    let lastClick = { element: null as Element | null, at: 0, count: 0 };
    const onClick = (event: MouseEvent) => {
      active();
      if (!page || !(event.target instanceof Element)) return;
      const element = event.target.closest("a, button, [role='button'], [data-track], summary") ?? event.target;
      const now = Date.now();
      lastClick = lastClick.element === element && now - lastClick.at < 800
        ? { element, at: now, count: lastClick.count + 1 }
        : { element, at: now, count: 1 };
      if (lastClick.count === 3) {
        enqueue({ kind: "event", path: page.path, pageId: page.pageId, name: "rage-click", label: element.tagName.toLowerCase() });
      }
      const click = clickLabel(event.target, page.path);
      if (click) enqueue({ kind: "click", path: page.path, pageId: page.pageId, name: click.name, label: click.label });
    };
    // A form counts as started on its first keystroke or choice, and as submitted when it is sent.
    const formName = (form: HTMLFormElement) => (form.dataset.track || form.getAttribute("name") || form.id || "form").slice(0, 60);
    const onInput = (event: Event) => {
      const form = event.target instanceof Element ? event.target.closest("form") : null;
      if (!page || !form) return;
      const name = formName(form);
      if (page.formsStarted.has(name)) return;
      page.formsStarted.add(name);
      enqueue({ kind: "event", path: page.path, pageId: page.pageId, name: "form-start", label: name });
    };
    const onSubmit = (event: SubmitEvent) => {
      if (!page || !(event.target instanceof HTMLFormElement)) return;
      enqueue({ kind: "event", path: page.path, pageId: page.pageId, name: "form-submit", label: formName(event.target) });
    };
    const onError = (message: string) => {
      if (!page || page.errors >= MAX_ERRORS_PER_PAGE) return;
      page.errors += 1;
      enqueue({ kind: "error", path: page.path, pageId: page.pageId, label: message.slice(0, 200) });
    };
    const onWindowError = (event: ErrorEvent) => onError(event.message || "Script error");
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      onError(`Unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", active, { passive: true });
    window.addEventListener("keydown", active);
    window.addEventListener("mousemove", active, { passive: true });
    window.addEventListener("touchstart", active, { passive: true });
    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("input", onInput, { capture: true });
    document.addEventListener("submit", onSubmit, { capture: true });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
      window.removeEventListener("mousemove", active);
      window.removeEventListener("touchstart", active);
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("input", onInput, { capture: true });
      document.removeEventListener("submit", onSubmit, { capture: true });
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
