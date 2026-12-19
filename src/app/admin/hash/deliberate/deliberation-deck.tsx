"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import "./room.css";
import Link from "@/components/workspace-link";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import { applicationStatusLabel, decisionOutcomeLabel, decisionStatusLabel, hashStageLabel } from "@/lib/labels";
import { initials } from "@/lib/initials";
import { matchesApplicantName } from "@/lib/speed-dating-roster";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { runAction } from "@/lib/run-action";
import { postCommand } from "@/lib/command-client";
import { HASH_STAGE_RULES, readRoomTally, type HashStage, type RoomTally } from "@/lib/hash-tally";
import { RoomBallot, type BallotCue } from "./room-ballot";
import { PrivateTally } from "./private-tally";
import { formatStars } from "@/lib/speed-dating-roster";
import { LIVE_SYNC_START, liveSyncNotice, nextLiveSync, pollOutcome, type PollOutcome } from "@/lib/live-sync";

export type DeckEntry = {
  id: string;
  name: string;
  major: string | null;
  classYear: string | null;
  status: string;
  // Set when this stage's result was already applied; the deck treats it as stamped.
  result: string | null;
  groupName: string | null;
  groupCase: { mean: number | null; band: string | null; count: number; criteria: { name: string; mean: number | null }[]; notes: string[] } | null;
  speedDating: { adjusted: number | null; mean: number | null; count: number; notes: string[] } | null;
  rounds: { name: string; score: number | null; count: number; spread: number | null; status: string }[];
  finalScore: number | null;
  impressions: { count: number; topTags: string[]; notes: string[] } | null;
  decision: { outcome: string; status: string } | null;
};

type Sort = "score" | "name";
function isRevealed(row: RoomTally) {
  return row.outcome === "OFFER" || row.outcome === "REJECT";
}

type RoomOperation = BallotCue | "apply";
type QueueState = "waiting" | "voting" | "ready" | "sealed" | "discussion" | "applied";

const QUEUE_LABELS: Record<QueueState, string> = {
  waiting: "Waiting to open",
  voting: "Voting",
  ready: "Ready to seal",
  sealed: "Sealed",
  discussion: "Discussion",
  applied: "Recorded",
};


const COMPACT_QUEUE_LABELS: Record<QueueState, string> = {
  waiting: "Wait",
  voting: "Voting",
  ready: "Ready",
  sealed: "Sealed",
  discussion: "Talk",
  applied: "Saved",
};

// Firefox can restore disabled buttons from the previous page load. Every
// control in this room must follow the current snapshot and operation.
const ROOM_BUTTON = { type: "button", autoComplete: "off" } as const;
const SORT_BUTTON = "min-h-11 min-w-11 rounded-sm px-3 py-1 text-sm font-semibold text-white/70 inset-ring inset-ring-white/20 hover:text-white aria-pressed:bg-white/[0.12] aria-pressed:text-white";
const HASH_RESULTS_URL = "/api/admin/hash-results";
const APPLY_TIMEOUT_MS = 15_000;
const MOTION_PREFERENCE_KEY = "mecg:hash-deck:motion";
const PRESENT_RETRY_MS = 2_000;
// Arrows still page the deck from a focused button; Enter and Space stay native there.
const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
const OWNS_ARROWS = `${TEXT_ENTRY}, a, summary, [role="link"], [tabindex]:not([data-deck-context])`;
const OWNS_KEYS = `${OWNS_ARROWS}, button, [role="button"]`;

function graders(count: number) {
  return `${count} grader${count === 1 ? "" : "s"}`;
}

function NotesList({ title, notes }: { title: string; notes: string[] }) {
  return (
    <div className="mt-5 min-w-0 text-left">
      <p className="text-sm font-semibold text-white/70">{title}</p>
      {notes.length ? (
        <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto text-sm leading-6 text-white/70">
          {notes.map((note, noteIndex) => <li key={`${noteIndex}-${note}`}>&ldquo;{note}&rdquo;</li>)}
        </ul>
      ) : <p className="mt-2 text-sm text-white/70">No notes</p>}
    </div>
  );
}

export default function DeliberationDeck({
  entries,
  cycleId,
  stage,
  canOperate,
  canDecide,
  canViewLiveSplit = false,
  showIdentity,
  initialPresentingId,
  initialTally,
}: {
  entries: DeckEntry[];
  cycleId: string;
  stage: HashStage | "FINAL";
  canOperate: boolean;
  canDecide: boolean;
  canViewLiveSplit?: boolean;
  showIdentity: boolean;
  initialPresentingId: string | null;
  initialTally?: RoomTally[];
}) {
  const storageKey = `mecg:hash-deck:${cycleId}:${stage}`;
  // Start still until browser preferences are known; this also prevents a
  // reduced-motion viewer seeing an animated first frame during hydration.
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean | null>(null);
  const [presentationMotion, setPresentationMotion] = useState(false);
  const [projectorView, setProjectorView] = useState(false);
  const projectorButtonRef = useRef<HTMLButtonElement>(null);
  // Only the tab that opts in moves members' phones, so a second laptop can browse freely.
  // It starts off on every load: Duplicate Tab copies sessionStorage and would make two presenters.
  const [presentingHere, setPresentingHere] = useState(false);
  const [phonesShowId, setPhonesShowId] = useState(initialPresentingId);
  const motionEnabled = presentationMotion && systemReducedMotion === false;
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setTimeout(() => {
      setSystemReducedMotion(media.matches);
      let enabled = true;
      try { enabled = window.sessionStorage.getItem(MOTION_PREFERENCE_KEY) !== "off"; } catch {}
      setPresentationMotion(enabled);
    }, 0);
    const update = () => {
      if (media.matches) setCue(null);
      setSystemReducedMotion(media.matches);
    };
    media.addEventListener("change", update);
    return () => { window.clearTimeout(timer); media.removeEventListener("change", update); };
  }, []);

  function togglePresentationMotion() {
    if (systemReducedMotion !== false) return;
    const enabled = !presentationMotion;
    setCue(null);
    setPresentationMotion(enabled);
    // This non-sensitive display preference lasts only in this browser tab.
    // Storage may be unavailable; the in-memory control must still work.
    try { window.sessionStorage.setItem(MOTION_PREFERENCE_KEY, enabled ? "on" : "off"); } catch {}
  }
  const [sort, setSort] = useState<Sort>("score");
  const [selectedId, setSelectedId] = useState<string | null>(() => entries.find((candidate) => candidate.id === initialPresentingId)?.id ?? entries[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const [failedHeadshots, setFailedHeadshots] = useState<Set<string>>(new Set());
  const [tally, setTally] = useState<Map<string, RoomTally>>(() => new Map(initialTally?.map((item) => [item.applicationId, item])));
  const [stageChanged, setStageChanged] = useState(false);
  // Ignore reads that started before a subsequent write, even if they arrive
  // after it commits. This also covers the new sealed-but-unrevealed state.
  const roomRevision = useRef(0);
  const [applied, setApplied] = useState<Record<string, string>>(() => Object.fromEntries(entries.flatMap((candidate) => candidate.result ? [[candidate.id, candidate.result]] : [])));
  const [revisit, setRevisit] = useState<Set<string>>(new Set());
  const [onlyRevisits, setOnlyRevisits] = useState(false);
  const [operation, setOperation] = useState<RoomOperation | null>(null);
  const [cue, setCue] = useState<{ id: string; kind: BallotCue } | null>(null);
  const [sync, setSync] = useState(LIVE_SYNC_START);
  const [presentError, setPresentError] = useState("");
  const [applyFailure, setApplyFailure] = useState<{ kind: "rejected" | "unknown"; operation: RoomOperation; message: string } | null>(null);
  const applyErrorRef = useRef<HTMLDivElement>(null);
  const operationRef = useRef<RoomOperation | null>(null);
  const waitingForLive = useRef(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const advanceButtonRef = useRef<HTMLButtonElement>(null);
  const focusAfterChange = useRef<{ id: string; kind: RoomOperation } | null>(null);
  const focusNextContext = useRef(false);
  useEffect(() => { if (applyFailure) applyErrorRef.current?.focus(); }, [applyFailure]);
  const searchRef = useRef<HTMLInputElement>(null);
  // Server order is by score; A to Z re-sorts here so the projector never reloads mid-discussion.
  const sorted = useMemo(() => sort === "score" ? entries : [...entries].sort((a, b) => a.name.localeCompare(b.name)), [entries, sort]);
  // The revisit filter drops itself once the last flag clears, so the deck never goes empty.
  const revisitCount = entries.filter((candidate) => revisit.has(candidate.id)).length;
  const ordered = onlyRevisits && revisitCount > 0 ? sorted.filter((candidate) => revisit.has(candidate.id)) : sorted;
  // A cursor outside the narrowed list lands on its first card.
  const index = Math.max(ordered.findIndex((candidate) => candidate.id === selectedId), 0);
  const entry = ordered[index];
  useLayoutEffect(() => {
    if (focusNextContext.current) {
      headingRef.current?.focus();
      focusNextContext.current = false;
    }
  }, [entry?.id]);

  // Move focus as soon as the new controls mount. A later animation frame
  // can steal focus from a facilitator already tabbing to the next action.
  useLayoutEffect(() => {
    const change = focusAfterChange.current;
    if (!change || operation) return;
    focusAfterChange.current = null;
    if (change.id !== entry?.id) return;
    if (change.kind === "open") headingRef.current?.focus();
    else if (change.kind === "apply") (advanceButtonRef.current ?? headingRef.current)?.focus();
    else resultRef.current?.focus({ preventScroll: true });
  }, [operation, entry?.id, applied, tally]);

  useEffect(() => {
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(storageKey); } catch {}
    // The board's cursor wins over this browser's memory so a second screen picks up where the room is.
    const preferred = [initialPresentingId, stored].find((id) => id && entries.some((candidate) => candidate.id === id));
    if (!preferred) return;
    const timer = window.setTimeout(() => setSelectedId(preferred), 0);
    return () => window.clearTimeout(timer);
  }, [entries, storageKey, initialPresentingId]);

  useEffect(() => {
    let stored: unknown;
    try { stored = JSON.parse(window.localStorage.getItem(`${storageKey}:revisit`) ?? "[]"); } catch {}
    if (!Array.isArray(stored)) return;
    const known = stored.filter((id) => entries.some((candidate) => candidate.id === id));
    if (!known.length) return;
    const timer = window.setTimeout(() => setRevisit(new Set(known)), 0);
    return () => window.clearTimeout(timer);
  }, [entries, storageKey]);

  // Presenting pointer for the phones. The cleanup is the debounce: arrow-key spam sends one POST.
  const entryId = entry?.id;
  const lastBroadcast = useRef<string | null>(null);
  // The applicant whose broadcast failed and is still wanted; the poll and one timer retry it.
  const failedBroadcast = useRef<string | null>(null);
  const retryBroadcastTimer = useRef<number | undefined>(undefined);
  const broadcast = useCallback(function send(applicationId: string, retryLater = true) {
    lastBroadcast.current = applicationId;
    window.clearTimeout(retryBroadcastTimer.current);
    void runAction("/api/cmd/hash.set_presenting", { cycleId, applicationId }, "Could not point the phones at this applicant").then((result) => {
      if (lastBroadcast.current !== applicationId) return;
      if (result.ok) {
        failedBroadcast.current = null;
        setPresentError("");
        setPhonesShowId(applicationId);
        return;
      }
      setPresentError(result.error);
      failedBroadcast.current = applicationId;
      if (retryLater) retryBroadcastTimer.current = window.setTimeout(() => {
        if (failedBroadcast.current === applicationId && lastBroadcast.current === applicationId) send(applicationId, false);
      }, PRESENT_RETRY_MS);
    });
  }, [cycleId]);
  useEffect(() => () => window.clearTimeout(retryBroadcastTimer.current), []);
  useEffect(() => {
    if (stageChanged || !canOperate || !presentingHere || !entryId || lastBroadcast.current === entryId) return;
    const timer = window.setTimeout(() => broadcast(entryId), 300);
    return () => window.clearTimeout(timer);
  }, [broadcast, canOperate, presentingHere, entryId, stageChanged]);

  function togglePresenting() {
    const enabled = !presentingHere;
    setPresentingHere(enabled);
    if (enabled && entry) broadcast(entry.id);
    else {
      lastBroadcast.current = null;
      failedBroadcast.current = null;
      window.clearTimeout(retryBroadcastTimer.current);
      setPresentError("");
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function tick() {
      if (document.visibilityState !== "visible" || waitingForLive.current || operationRef.current) return;
      waitingForLive.current = true;
      const revision = roomRevision.current;
      let outcome: PollOutcome = "failed";
      try {
        const response = await authorizedFetch(`/api/admin/hash/live?cycleId=${encodeURIComponent(cycleId)}`, { cache: "no-store" });
        outcome = pollOutcome(response.status);
        if (outcome === "ok") {
          const body = (await response.json()) as { tally: unknown[]; presentingId?: string | null; stage?: string | null };
          if (!cancelled && revision === roomRevision.current && !operationRef.current) {
            if (body.stage !== stage) {
              setStageChanged(true);
              setTally(new Map());
              setCue(null);
              failedBroadcast.current = null;
              lastBroadcast.current = null;
              window.clearTimeout(retryBroadcastTimer.current);
              return;
            }
            const updated = new Map<string, RoomTally>();
            for (const item of body.tally) {
              const next = readRoomTally(item);
              if (!next || updated.has(next.applicationId)) throw new Error("Invalid ballot");
              updated.set(next.applicationId, next);
            }
            setTally(updated);
            setPhonesShowId(body.presentingId ?? null);
          }
        }
      } catch { outcome = "failed"; }
      finally { waitingForLive.current = false; }
      if (cancelled) return;
      setSync((current) => nextLiveSync(current, outcome));
      const failed = failedBroadcast.current;
      if (outcome === "ok" && failed && failed === lastBroadcast.current) broadcast(failed, false);
    }
    if (!initialTally) void tick();
    const timer = window.setInterval(() => void tick(), 3000);
    document.addEventListener("visibilitychange", tick);
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [broadcast, cycleId, initialTally, stage]);

  const row = entry ? tally.get(entry.id) : undefined;
  const mayManageBallot = canOperate || (stage === "FINAL" && canDecide);
  const mayApply = stage === "FINAL" ? canDecide : canOperate;
  const canOpen = mayManageBallot && !!entry && !isApplied(entry) && row?.outcome === "WAITING";
  const canSeal = mayManageBallot && !!entry && !isApplied(entry) && row?.outcome === "BLIND" && row.total >= row.quorum;
  const canReveal = mayManageBallot && !!entry && !isApplied(entry) && row?.outcome === "SEALED";
  const revealed = !!row && isRevealed(row);
  const canApply = mayApply && !!entry && !isApplied(entry) && revealed;
  const queue: Record<QueueState, DeckEntry[]> = { waiting: [], voting: [], ready: [], sealed: [], discussion: [], applied: [] };
  for (const candidate of sorted) {
    const item = tally.get(candidate.id);
    if (isApplied(candidate)) queue.applied.push(candidate);
    else if (item) {
      const state = item.outcome === "WAITING" ? "waiting" : item.outcome === "SEALED" ? "sealed" : isRevealed(item) ? "discussion" : item.total >= item.quorum ? "ready" : "voting";
      queue[state].push(candidate);
    }
  }

  function isApplied(candidate: DeckEntry) {
    return Boolean(applied[candidate.id] || (stage === "FINAL" && candidate.decision));
  }

  function select(id: string) {
    if (operationRef.current || id === entry?.id) return;
    if (headingRef.current?.closest(".deck-card")?.contains(document.activeElement)) focusNextContext.current = true;
    setApplyFailure(null);
    setCue(null);
    setSelectedId(id);
    try { window.localStorage.setItem(storageKey, id); } catch {}
  }

  function toggleRevisit() {
    if (operationRef.current || !entry) return;
    const next = new Set(revisit);
    if (!next.delete(entry.id)) next.add(entry.id);
    setRevisit(next);
    try { window.localStorage.setItem(`${storageKey}:revisit`, JSON.stringify([...next])); } catch {}
  }

  function step(delta: number) {
    const next = ordered[index + delta];
    if (next) select(next.id);
  }

  function jumpToQueue(state: QueueState) {
    if (operationRef.current || !queue[state].length) return;
    const items = queue[state];
    const at = items.findIndex((candidate) => candidate.id === entry?.id);
    setOnlyRevisits(false);
    focusNextContext.current = true;
    select(items[(at + 1) % items.length].id);
  }

  function advance() {
    const next = [...ordered.slice(index + 1), ...ordered.slice(0, index)].find((candidate) => !isApplied(candidate));
    if (!next) return;
    focusNextContext.current = true;
    select(next.id);
  }

  const allowed = { open: canOpen, seal: canSeal, reveal: canReveal, apply: canApply };

  async function updateRoom(kind: RoomOperation) {
    if (stageChanged || !entry || operationRef.current || !allowed[kind]) return;
    roomRevision.current++;
    const target = entry;
    const final = stage === "FINAL";
    operationRef.current = kind;
    setOperation(kind);
    setApplyFailure(null);
    try {
      // The final decision is written by the decisions route; every other room step is a command.
      const { response, body } = kind === "apply" && final
        ? await fetchJsonWithTimeout(
          HASH_RESULTS_URL,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId: target.id }) },
          APPLY_TIMEOUT_MS,
          authorizedFetch,
        )
        : await postCommand(
          kind === "apply" ? "hash.apply_stage" : `hash.${kind}_ballot`,
          { applicationId: target.id, cycleId, stage },
          { timeoutMs: APPLY_TIMEOUT_MS },
        );
      if (!response.ok && (response.status >= 500 || response.status === 408)) throw new Error("Operation unconfirmed");
      const payload = body && typeof body === "object" ? body as Record<string, unknown> : null;
      if (!response.ok) {
        setApplyFailure({ kind: "rejected", operation: kind, message: typeof payload?.error === "string" ? payload.error : "The room could not save this change." });
        return;
      }
      if (kind === "open") {
        if (payload?.id !== true) throw new Error("Opening unconfirmed");
        setTally((current) => {
          const previous = current.get(target.id);
          return previous?.outcome === "WAITING" ? new Map(current).set(target.id, { ...previous, outcome: "BLIND" }) : current;
        });
        if (motionEnabled) setCue({ id: target.id, kind });
      } else if (kind === "seal" || kind === "reveal") {
        const confirmed = readRoomTally(payload?.tally);
        if (!confirmed || confirmed.applicationId !== target.id ||
            (kind === "seal" ? confirmed.outcome !== "SEALED" : !isRevealed(confirmed))) {
          throw new Error("Ballot change unconfirmed");
        }
        setTally((current) => new Map(current).set(target.id, confirmed));
        setCue(motionEnabled ? { id: target.id, kind } : null);
      } else {
        const status = final ? payload?.outcome : payload?.id;
        const confirmed = final ? status === "OFFER" || status === "REJECT" : status === HASH_STAGE_RULES[stage].pass || status === "REJECTED";
        if (!confirmed || typeof status !== "string") throw new Error("Apply unconfirmed");
        setApplied((current) => ({ ...current, [target.id]: status }));
        setCue(null);
      }
      focusAfterChange.current = { id: target.id, kind };
    } catch {
      setApplyFailure({
        kind: "unknown",
        operation: kind,
        message: kind === "open"
          ? "The room didn’t receive a response. Reload to check whether voting opened."
          : kind === "seal"
          ? "The room didn’t receive a response. Reload to check whether the ballot was sealed."
          : kind === "reveal"
          ? "The room didn’t receive a response. Reload to check whether the result was revealed."
          : "The room didn’t receive a response. Reload to check whether the result was recorded.",
      });
    } finally {
      operationRef.current = null;
      setOperation(null);
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.key === "Escape" && projectorView) {
        event.preventDefault();
        setProjectorView(false);
        projectorButtonRef.current?.focus();
        return;
      }
      const target = event.target;
      const arrow = event.key === "ArrowLeft" || event.key === "ArrowRight";
      if (target instanceof Element && (target.closest("dialog") || target.closest(arrow ? OWNS_ARROWS : OWNS_KEYS))) return;
      if (event.key === "/" && !projectorView) { event.preventDefault(); searchRef.current?.focus(); return; }
      if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
      if (event.key === "Enter" && entry && isApplied(entry)) { event.preventDefault(); advance(); }
      if (event.key.toLowerCase() === "u") { event.preventDefault(); toggleRevisit(); }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const matches = query.trim() ? ordered.filter((candidate) => matchesApplicantName(candidate.name, query)).slice(0, 8) : [];
  function jump(id: string) {
    if (operationRef.current) return;
    if (id === entry?.id) headingRef.current?.focus();
    else focusNextContext.current = true;
    select(id);
    setQuery("");
    searchRef.current?.blur();
  }

  if (stageChanged) {
    return (
      <main className="deck-root grid min-h-dvh place-content-center gap-4 bg-mecg-navy p-6 text-center text-white">
        <p role="alert">This Hash stage has changed. Reload to join the current stage.</p>
        <button {...ROOM_BUTTON} className="room-primary" onClick={() => window.location.reload()}>Reload room</button>
      </main>
    );
  }

  if (!entry) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-mecg-navy p-6 text-white/70">
        <p>No applicants to discuss yet.</p>
        <Link href={withWorkspaceCycle("/admin/hash", cycleId)} className="inline-flex min-h-11 items-center text-sm text-white underline decoration-white/40 underline-offset-2 hover:decoration-white">Back to Hash</Link>
      </main>
    );
  }

  const stageHash = entry.finalScore === null && entry.rounds.length === 0;
  const groupCase = entry.groupCase;
  const speedDating = entry.speedDating;
  const outcome = applied[entry.id] ?? (stage === "FINAL" ? entry.decision?.outcome : null);
  const flagged = revisit.has(entry.id);
  const labelForResult = (status: string) => stage === "FINAL" ? decisionOutcomeLabel(status) : applicationStatusLabel(status);
  const phoneRow = phonesShowId ? tally.get(phonesShowId) : null;
  const openBallots = [...queue.voting, ...queue.ready];
  const phonesShowName = phoneRow?.outcome === "BLIND"
    ? entries.find((candidate) => candidate.id === phonesShowId)?.name
    : openBallots.length === 1 ? openBallots[0].name : null;
  const memberDisplay = phonesShowName ?? (openBallots.length ? `${openBallots.length} open ballots`
    : phoneRow?.outcome === "WAITING" ? "Hidden until voting opens" : phoneRow ? "Ballot closed" : "Waiting for voting");
  const ballotCue = motionEnabled && cue?.id === entry.id &&
    ((cue.kind === "open" && row?.outcome === "BLIND") || (cue.kind === "seal" && row?.outcome === "SEALED") || (cue.kind === "reveal" && revealed))
    ? cue.kind : undefined;
  const showingReveal = ballotCue === "reveal" && revealed;
  const allApplied = ordered.length > 0 && ordered.every(isApplied);
  const nextAvailable = ordered.some((candidate) => candidate.id !== entry.id && !isApplied(candidate));

  return (
    <main data-motion={motionEnabled ? "on" : "off"} data-projector={projectorView || undefined} className="deck-root min-h-dvh bg-mecg-navy text-white">
      <div className="room-wrap">
        <header className="room-header">
          <div className="flex items-center gap-4">
            <Image src="/logos/mecg-white.svg" alt="MECG" width={112} height={36} className="hidden h-8 w-auto sm:block" />
            <div className="sm:border-l sm:border-white/15 sm:pl-4">
              <p className="text-lg font-bold">Hash room</p>
              <p className="text-sm text-white/70">{hashStageLabel(stage)}</p>
            </div>
            <p role="status" className="live-sync-status" data-dark>
              {liveSyncNotice(sync) === "reconnecting" && "Reconnecting…"}
              {liveSyncNotice(sync) === "session-ended" && (
                <>
                  Your session ended.{" "}
                  <button {...ROOM_BUTTON} onClick={() => window.location.reload()} className="min-h-11 underline underline-offset-2 hover:text-white">
                    Reload
                  </button>{" "}
                  to keep the live tally.
                </>
              )}
            </p>
          </div>
          <div className="room-view-controls">
            <Link
              href={withWorkspaceCycle("/admin/hash", cycleId)}
              className="room-exit inline-flex min-h-11 min-w-11 items-center justify-center text-sm text-white/70 underline decoration-white/30 underline-offset-2 hover:text-white hover:decoration-white"
            >
              Exit
            </Link>
            <button
              {...ROOM_BUTTON}
              ref={projectorButtonRef}
              onClick={() => setProjectorView((current) => !current)}
              className={`${SORT_BUTTON} room-view-toggle`}
              aria-keyshortcuts={projectorView ? "Escape" : undefined}
            >
              {projectorView ? "Back to room" : "Projector view"}
            </button>
          </div>
          <div className="room-search relative">
            <input
              ref={searchRef}
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && matches[0]) {
                  event.preventDefault();
                  jump(matches[0].id);
                }
                if (event.key === "Escape") setQuery("");
              }}
              placeholder="Jump to a name"
              aria-label="Jump to a name"
              className="min-h-11 w-full rounded-sm bg-white/10 px-4 py-2 text-sm text-white placeholder:text-white/70 inset-ring inset-ring-white/15 focus:outline-white focus:inset-ring-white/40"
            />
            {query.trim() && !matches.length && (
              <p role="status" className="absolute top-full z-10 w-full bg-mecg-navy p-3 text-sm">
                No matching applicant
              </p>
            )}
            {matches.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-mecg-navy inset-ring inset-ring-white/15">
                {matches.map((candidate) => (
                  <li key={candidate.id}>
                    <button
                      {...ROOM_BUTTON}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => jump(candidate.id)}
                      className="min-h-11 w-full px-4 py-2 text-left text-sm text-white hover:bg-white/10 hover:text-white"
                    >
                      {candidate.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="room-sort">
            <button {...ROOM_BUTTON} aria-pressed={sort === "score"} disabled={!!operation} onClick={() => setSort("score")} className={SORT_BUTTON}>
              By score
            </button>
            <button {...ROOM_BUTTON} aria-pressed={sort === "name"} disabled={!!operation} onClick={() => setSort("name")} className={SORT_BUTTON}>
              A to Z
            </button>
            <button
              {...ROOM_BUTTON}
              aria-pressed={onlyRevisits && revisitCount > 0}
              disabled={!!operation || revisitCount === 0}
              onClick={() => setOnlyRevisits((current) => !current)}
              className={`${SORT_BUTTON} disabled:opacity-30`}
            >
              Revisits ({revisitCount})
            </button>
          </div>
        </header>
        <nav aria-label="Jump by ballot status" className="room-queue">
          {(Object.keys(QUEUE_LABELS) as QueueState[]).map((state) => (
            <button
              key={state}
              {...ROOM_BUTTON}
              disabled={!!operation || queue[state].length === 0}
              onClick={() => jumpToQueue(state)}
              aria-label={`${queue[state].length} ${QUEUE_LABELS[state]}`}
              aria-current={queue[state].includes(entry) ? "step" : undefined}
              className="min-h-11 text-left text-sm hover:bg-white/10"
            >
              <strong className="mr-2 font-semibold tabular">{queue[state].length}</strong>
              <span className="hidden sm:inline">{QUEUE_LABELS[state]}</span>
              <span className="sm:hidden">{COMPACT_QUEUE_LABELS[state]}</span>
            </button>
          ))}
        </nav>
        <div className="room-broadcast">
          <p id="deck-present-help" className="text-sm" role="status">
            <span className="text-white/70">Member display</span>{" "}
            <strong>{memberDisplay}</strong>
          </p>
          {canOperate && (
            <button
              {...ROOM_BUTTON}
              aria-pressed={presentingHere}
              aria-describedby="deck-present-help"
              onClick={togglePresenting}
              className={`${SORT_BUTTON} deck-present min-h-11`}
            >
              Present to members
            </button>
          )}
          {presentError && <p role="alert" className="w-full text-sm text-danger-on-dark">{presentError}</p>}
        </div>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {index + 1} of {ordered.length}: {entry.name}
        </p>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {operation === "seal" ? "Sealing ballot…" : operation === "reveal" ? "Revealing result…" : operation === "apply" ? "Recording result…" : outcome ? `Recorded: ${labelForResult(outcome)}` : ""}
        </p>
        <div className="deck-card">
          <div className="room-stage">
            <div className="room-applicant">
              <div key={entry.id} className="room-profile">
                <div className="room-portrait">
                  {!showIdentity || failedHeadshots.has(entry.id) ? (
                    <>
                      <svg viewBox="0 0 200 250" aria-hidden="true" fill="none" stroke="var(--color-public-rule)" strokeWidth=".65">
                        {Array.from({ length: 18 }, (_, i) => (
                          <path key={i} d={`M-8 ${42 + i * 6}Q${64 + i * 3} ${-26 + i * 6} 218 ${42 - i * 6} M-10 ${198 + i * 6}Q${144 - i * 3} ${290 - i * 6} 212 ${188 - i * 5}`} />
                        ))}
                      </svg>
                      <span className="deck-name flex size-16 items-center justify-center sm:size-20" aria-hidden="true">
                        {initials(entry.name)}
                      </span>
                    </>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route
                    <img
                      ref={(image) => {
                        // A cached/fast image failure can precede hydration and its onError handler.
                        if (image?.complete && image.naturalWidth === 0) setFailedHeadshots((current) => new Set(current).add(entry.id));
                      }}
                      src={`/api/admin/applications/${encodeURIComponent(entry.id)}/headshot`}
                      alt=""
                      className="size-full object-cover"
                      onError={() => setFailedHeadshots((current) => new Set(current).add(entry.id))}
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 ref={headingRef} tabIndex={-1} data-deck-context className="deck-name room-name">
                      {entry.name}
                    </h1>
                    {outcome && <span className="rounded-full bg-white/[0.12] px-3 py-1 text-sm font-semibold">{labelForResult(outcome)}</span>}
                    {flagged && <span className="rounded-full bg-warning-wash px-3 py-1 text-sm font-semibold text-warning">Revisit</span>}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-white sm:mt-3 sm:text-2xl">{[entry.classYear, entry.major].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-sm font-semibold text-white/70">
                    {[entry.groupName, applicationStatusLabel(entry.status)].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <div className="room-navigation">
                <span className="room-position">Applicant {index + 1} of {ordered.length}</span>
                <button
                  {...ROOM_BUTTON}
                  onClick={() => step(-1)}
                  disabled={index <= 0 || !!operation}
                  className="min-h-11 min-w-11 rounded-sm px-2 py-2 text-sm text-white/70 inset-ring inset-ring-white/20 hover:text-white disabled:opacity-30"
                >
                  <span aria-hidden="true" className="mr-2 hidden sm:inline">
                    ←
                  </span>
                  Previous
                </button>

                <button
                  {...ROOM_BUTTON}
                  aria-pressed={flagged}
                  onClick={toggleRevisit}
                  disabled={!!operation}
                  className={`${SORT_BUTTON} px-2 py-2 text-sm font-normal disabled:opacity-30`}
                >
                  Revisit (U)
                </button>
                <button
                  {...ROOM_BUTTON}
                  onClick={() => step(1)}
                  disabled={index >= ordered.length - 1 || !!operation}
                  className="min-h-11 min-w-11 rounded-sm px-2 py-2 text-sm text-white/70 inset-ring inset-ring-white/20 hover:text-white disabled:opacity-30"
                >
                  Next
                  <span aria-hidden="true" className="ml-2 hidden sm:inline">
                    →
                  </span>
                </button>
              </div>
            </div>
            <section
              key={entry.id}
              aria-label="Room vote"
              className="room-vote"
              data-cue={ballotCue}
              onAnimationEnd={(event) => {
                if ((ballotCue === "reveal" && ["unfold-tally", "close-tally"].includes(event.animationName)) ||
                    (ballotCue === "seal" && event.animationName === "press-seal") ||
                    (ballotCue === "open" && event.animationName === "lift-slip")) setCue(null);
              }}
            >
              <RoomBallot
                row={row}
                cue={ballotCue}
                recorded={outcome ? labelForResult(outcome) : null}
                advanceTo={stage === "FINAL" ? null : applicationStatusLabel(HASH_STAGE_RULES[stage].pass)}
                headingRef={resultRef}
              />
              <div className="room-actions">
                {canOpen && (
                  <button
                    {...ROOM_BUTTON}
                    disabled={!!operation || applyFailure?.kind === "unknown"}
                    onClick={() => void updateRoom("open")}
                    className="room-primary"
                  >
                    {operation === "open" ? "Opening voting…" : "Open voting"}
                  </button>
                )}
                {canSeal && (
                  <button
                    {...ROOM_BUTTON}
                    disabled={!!operation || applyFailure?.kind === "unknown"}
                    onClick={() => void updateRoom("seal")}
                    className="room-primary"
                  >
                    {operation === "seal" ? "Sealing ballot…" : "Seal ballot"}
                  </button>
                )}
                {canViewLiveSplit && !projectorView && !operation && !outcome && !sync.signedOut && row?.outcome === "BLIND" && (
                  <PrivateTally
                    key={`${cycleId}:${stage}:${entry.id}`}
                    cycleId={cycleId}
                    stage={stage}
                    applicationId={entry.id}
                    name={entry.name}
                    quorum={row.quorum}
                  />
                )}
                {canReveal && (
                  <button
                    {...ROOM_BUTTON}
                    disabled={!!operation || applyFailure?.kind === "unknown"}
                    onClick={() => void updateRoom("reveal")}
                    className="room-primary"
                  >
                    {operation === "reveal" ? "Revealing result…" : "Reveal result"}
                  </button>
                )}
                {showingReveal && (
                  <button
                    {...ROOM_BUTTON}
                    onClick={() => { setCue(null); resultRef.current?.focus({ preventScroll: true }); }}
                    className={`${SORT_BUTTON} room-secondary`}
                  >
                    Skip animation
                  </button>
                )}
                {canApply && !showingReveal && (
                  <button
                    {...ROOM_BUTTON}
                    disabled={!!operation || applyFailure?.kind === "unknown"}
                    onClick={() => void updateRoom("apply")}
                    className="room-primary"
                  >
                    {operation === "apply" ? "Recording result…" : "Record result"}
                  </button>
                )}
                {motionEnabled && revealed && !showingReveal && !operation && (
                  <button
                    {...ROOM_BUTTON}
                    onClick={() => { setCue({ id: entry.id, kind: "reveal" }); resultRef.current?.focus({ preventScroll: true }); }}
                    className={`${SORT_BUTTON} room-secondary room-replay`}
                  >
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" />
                    </svg>
                    Replay reveal
                  </button>
                )}
                {outcome && nextAvailable && !showingReveal && (
                  <button ref={advanceButtonRef} {...ROOM_BUTTON} onClick={advance} className={`${SORT_BUTTON} room-secondary`}>
                    Next unresolved applicant
                  </button>
                )}
              </div>
              {applyFailure && (
                <div ref={applyErrorRef} tabIndex={-1} role="alert" id="deck-apply-error" className="mt-4 text-sm leading-6">
                  <p>{applyFailure.message}</p>
                  {applyFailure.kind === "unknown" ? (
                    <button {...ROOM_BUTTON} onClick={() => window.location.reload()} className={`${SORT_BUTTON} room-secondary`}>
                      Reload room
                    </button>
                  ) : (
                    <button
                      {...ROOM_BUTTON}
                      disabled={!allowed[applyFailure.operation]}
                      onClick={() => void updateRoom(applyFailure.operation)}
                      className={`${SORT_BUTTON} room-secondary`}
                    >
                      Try again
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
          <div className="room-settings">
            <div className="flex items-center gap-3">
              <button
                {...ROOM_BUTTON}
                aria-pressed={motionEnabled}
                aria-describedby="deck-motion-help"
                disabled={systemReducedMotion !== false}
                onClick={togglePresentationMotion}
                className={`${SORT_BUTTON} min-h-11 disabled:opacity-60`}
              >
                Presentation motion
              </button>
              <p id="deck-motion-help" className="text-sm text-white/70" role="status">
                {systemReducedMotion === null
                  ? "Off while checking your device motion preference."
                  : systemReducedMotion
                    ? "Off — your device requests reduced motion."
                    : motionEnabled
                      ? "On for this tab."
                      : "Off for this browser tab. Results appear without motion."}
              </p>
            </div>
          </div>
          <section aria-label="Evidence" className="room-evidence">
            {!stageHash && (
              <div className="room-rounds">
                <p className="font-semibold">
                  Weighted score <strong className="deck-name ml-2 text-3xl">{entry.finalScore === null ? "Pending" : entry.finalScore.toFixed(1)}</strong>
                </p>
                {entry.rounds.map((round) => (
                  <div key={round.name}>
                    <p>
                      {round.name} <strong>{round.score === null ? (round.status === "PENDING" ? "Pending" : "—") : round.score.toFixed(1)}</strong>
                    </p>
                    <p className="text-sm text-white/70">
                      {round.count} ratings{round.spread != null ? ` · spread ${round.spread.toFixed(0)}` : ""}
                      {round.status === "REVIEW" ? " · review" : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <div className="room-sources">
              <div>
                <p className="text-sm font-semibold text-white/70">Group Case</p>
                {groupCase?.mean != null ? (
                  <>
                    <p className="tabular mt-1 text-4xl font-bold">
                      {groupCase.mean.toFixed(1)}
                      <span className="ml-1 text-base font-normal text-white/70">/ 40</span>
                    </p>
                    <p className="mt-1 text-lg font-semibold">{groupCase.band}</p>
                    <p className="text-sm text-white/70">{graders(groupCase.count)}</p>
                    <div className="mt-4 grid gap-1 text-sm">
                      {groupCase.criteria.map((criterion) => (
                        <div key={criterion.name} title={criterion.name} className="flex justify-between gap-2">
                          <p className="text-white/70">{criterion.name}</p>
                          <p className="tabular font-semibold">{criterion.mean == null ? "—" : criterion.mean.toFixed(1)}</p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-2xl text-white/70">Not graded</p>
                )}
                <NotesList title="Group Case notes" notes={groupCase?.notes ?? []} />
              </div>
              <div>
                <p className="text-sm font-semibold text-white/70">Speed Dating</p>
                {speedDating && speedDating.count > 0 ? (
                  <>
                    <p className="tabular mt-1 text-4xl font-bold">{speedDating.adjusted == null ? formatStars(null) : formatStars(speedDating.adjusted)}</p>
                    <p className="mt-1 text-sm text-white/70">
                      raw {speedDating.mean == null ? "—" : speedDating.mean.toFixed(1)} · {graders(speedDating.count)}
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-2xl text-white/70">Not graded</p>
                )}
                <NotesList title="Speed Dating notes" notes={speedDating?.notes ?? []} />
              </div>
              <div className="flex flex-col items-start gap-2">
                <p className="text-sm font-semibold text-white/70">Event observations</p>
                {entry.impressions ? (
                  <>
                    <p className="text-sm text-white/70">
                      {entry.impressions.count} observation{entry.impressions.count === 1 ? "" : "s"}
                    </p>
                    {entry.impressions.topTags.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {entry.impressions.topTags.map((tag) => (
                          <span key={tag} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/70 inset-ring inset-ring-white/10">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {entry.impressions.notes.length > 0 && (
                      <ul className="mt-2 max-w-xl space-y-1 text-sm leading-6 text-white/70">
                        {entry.impressions.notes.slice(0, 5).map((note, noteIndex) => (
                          <li key={`${noteIndex}-${note}`}>{note}</li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-white/70">None recorded</p>
                )}
              </div>
            </div>
            {entry.decision && (
              <span className="rounded-full bg-mecg-orange px-4 py-2 text-sm font-semibold text-mecg-navy">
                {decisionOutcomeLabel(entry.decision.outcome)} · {decisionStatusLabel(entry.decision.status)}
              </span>
            )}
          </section>
        </div>
        {allApplied && (
          <p role="status" className="mb-4 text-center text-sm text-white/70">
            Applied results are shown for every applicant in this view. Return to Hash to check stage readiness.
          </p>
        )}
      </div>
    </main>
  );
}
