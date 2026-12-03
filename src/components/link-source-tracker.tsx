"use client";

import { useEffect } from "react";
import { LINK_SOURCE_COOKIE, LINK_SOURCE_MAX_AGE_SECONDS, normalizeLinkSource } from "@/lib/link-source";

// Reads ?from=<tag> once per page load. It remembers the tag for 30 days so a later interest sign-up
// carries it, and reports the visit at most once per tag per day. It reads window.location instead of
// useSearchParams so the public pages stay statically rendered.
export default function LinkSourceTracker() {
  useEffect(() => {
    const source = normalizeLinkSource(new URLSearchParams(window.location.search).get("from"));
    if (!source) return;
    document.cookie = `${LINK_SOURCE_COOKIE}=${source}; Path=/; Max-Age=${LINK_SOURCE_MAX_AGE_SECONDS}; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
    const today = new Date().toISOString().slice(0, 10);
    const key = `mecg-link-visit:${source}`;
    try {
      if (window.localStorage.getItem(key) === today) return;
      window.localStorage.setItem(key, today);
    } catch {
      // Private browsing can refuse storage; count the visit anyway.
    }
    void fetch("/api/links/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source }), keepalive: true }).catch(() => {});
  }, []);
  return null;
}
