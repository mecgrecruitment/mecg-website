"use client";

import { useEffect, useRef, useState } from "react";
import { NO_NAV_CONTEXT, parseNavContextPayload, type WorkspaceNavContext, type WorkspaceNavContextPayload } from "@/lib/workspace-navigation";

// A task link is "fresh enough" for this long; moving to another page after that
// asks the server again, so a count does not outlive the work that changed it.
const FRESH_MS = 20_000;

/**
 * The task-driven navigation facts (screening count, Speed Dating, Group Case, live
 * event, project lead) for the cohort in the URL.
 *
 * The workspace layout renders once and is not re-rendered when the search params
 * change, so the server sends the context for the cohort it rendered and this reads
 * every other cohort from /api/member/workspace/nav. No router.refresh(), so a
 * cohort switch cannot loop through a second layout render. While another cohort's
 * context is loading its task links are hidden rather than guessed, and the
 * capability links (which are known for every cohort) stay.
 */
export function useWorkspaceNavContext({ cycleId, renderedCycleId, initial, initialLeadsProject, pathname }: {
  cycleId: string;
  renderedCycleId: string;
  initial: WorkspaceNavContext;
  initialLeadsProject: boolean;
  pathname: string;
}): { context: WorkspaceNavContext; leadsProject: boolean; loading: boolean } {
  const [fetched, setFetched] = useState<Record<string, WorkspaceNavContextPayload>>({});
  const seenAtRef = useRef<Record<string, number>>({});
  // The render's own context is as old as the page load, which `Date.now()` in an effect would
  // not know; treat it as just fetched the first time the effect runs.
  const hydrated = useRef(false);

  useEffect(() => {
    const seen = seenAtRef.current;
    const now = Date.now();
    if (!hydrated.current) {
      hydrated.current = true;
      seen[renderedCycleId] = now;
    }
    const last = seen[cycleId];
    if (last !== undefined && now - last < FRESH_MS) return;
    seen[cycleId] = now;
    const controller = new AbortController();
    let settled = false;
    fetch(`/api/member/workspace/nav?cycleId=${encodeURIComponent(cycleId)}`, { signal: controller.signal, credentials: "same-origin", headers: { Accept: "application/json" } })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))
      .then((body: unknown) => {
        settled = true;
        const payload = parseNavContextPayload(body, cycleId);
        if (payload) setFetched((previous) => ({ ...previous, [cycleId]: payload }));
        else delete seen[cycleId];
      })
      .catch(() => {
        // A failed read leaves the previous links and allows the next page to retry.
        settled = true;
        if (!controller.signal.aborted) delete seen[cycleId];
      });
    return () => {
      // A read cut short by the next navigation must not count as fresh.
      if (!settled) delete seen[cycleId];
      controller.abort();
    };
  }, [cycleId, renderedCycleId, pathname]);

  const entry = fetched[cycleId];
  if (entry) return { context: entry.context, leadsProject: entry.leadsProject, loading: false };
  if (cycleId === renderedCycleId) return { context: initial, leadsProject: initialLeadsProject, loading: false };
  return { context: NO_NAV_CONTEXT, leadsProject: initialLeadsProject, loading: true };
}
