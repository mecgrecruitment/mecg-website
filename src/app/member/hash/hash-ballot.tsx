"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type Ref } from "react";
import dynamic from "next/dynamic";
import { authorizedFetch, retryOnNetworkError } from "@/lib/client-fetch";
import { initials } from "@/lib/initials";
import { matchesApplicantName } from "@/lib/speed-dating-roster";
import { LIVE_SYNC_START, liveSyncNotice, nextLiveSync } from "@/lib/live-sync";
import type { HashStage } from "@/lib/hash-tally";
import { hashBallotApplicant, openBallotIds, pollHashLive, timedHashRead, type HashLive } from "@/lib/hash-live";
import { useSupabase } from "@/lib/supabase/client";
import "./ballot.css";
import { BallotEnvelope } from "@/components/ballot-envelope";
import TallyStrip from "@/components/tally-strip";
import { ballotList, pinnedBallotId, shouldScrollToPresenting, unvotedIds } from "./ballot-list";

// Load the dialog only for a pinned observer with an open ballot.
const PrivateTally = dynamic(() => import("@/app/admin/hash/deliberate/private-tally").then((m) => m.PrivateTally));
const NOTE_DEBOUNCE_MS = 800;
const NOTE_LIMIT = 1000;
const LIVE_POLL_MS = 3000;
type Vote = "YES" | "NO" | "UNSURE" | "";
const CHOICES: { value: Exclude<Vote, "">; label: string; key: string; glyph: string }[] = [
  { value: "YES", label: "Yes", key: "y", glyph: "M5 12.5 10 17l9-10" },
  { value: "UNSURE", label: "Unsure", key: "u", glyph: "M9 9a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8v.5 M12 17.5v.01" },
  { value: "NO", label: "No", key: "n", glyph: "M6 6l12 12 M18 6 6 18" },
];
const NOTE_SOURCES: { source: string; label: string }[] = [
  { source: "SPEED_DATING", label: "Speed Dating" },
  { source: "GROUP_CASE", label: "Group Case" },
];
type Row = { vote: Vote; note: string };
type RowStatus = { kind: "saving" | "saved" | "error" | "hint"; message?: string };
type Note = { source: string; note: string };
type PendingNote = { timer: number; vote: Exclude<Vote, "">; note: string };
export type BallotApplicant = { id: string; name: string; meta: string };
export type BallotVote = { application_id: string; vote: string; note: string | null };

function grow(node: HTMLTextAreaElement | null) {
  if (!node) return;
  node.style.height = "auto";
  node.style.height = `${node.scrollHeight}px`;
}

// Grader notes grouped by round. `notes` is undefined while a lazy fetch is in flight.
function ApplicantNotes({ notes, dark }: { notes: Note[] | null | undefined; dark?: boolean }) {
  const heading = dark ? "text-white/70" : "text-muted";
  const body = dark ? "text-white/70" : "text-mecg-navy";
  if (notes === null) return <p className={`text-sm ${heading}`}>Notes unavailable. Close and reopen to retry.</p>;
  if (!notes) return <p className={`text-sm ${heading}`}>Loading notes…</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {NOTE_SOURCES.map(({ source, label }) => {
        const matching = notes.filter((note) => note.source === source);
        return (
          <div key={source} className="min-w-0">
            <p className={`text-sm font-semibold ${heading}`}>{label}</p>
            {matching.length ? (
              <ul className={`mt-1 space-y-1 text-sm leading-6 ${body}`}>
                {matching.map((note, noteIndex) => <li key={`${noteIndex}-${note.note}`}>&ldquo;{note.note}&rdquo;</li>)}
              </ul>
            ) : <p className={`mt-1 text-sm ${heading}`}>No notes yet</p>}
          </div>
        );
      })}
    </div>
  );
}

function isTyping(element: Element | null) {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement || (element instanceof HTMLElement && element.isContentEditable);
}

function BallotRow({ id, name, meta, row, rowStatus, stamped, dark, rowRef, onCast, onEditNote, onFlushNote }: {
  id: string;
  stamped: number;
  name: string;
  meta: string;
  row: Row;
  rowStatus: RowStatus | undefined;
  dark?: boolean;
  rowRef?: Ref<HTMLDivElement>;
  onCast: (applicationId: string, vote: Exclude<Vote, "">) => void;
  onEditNote: (applicationId: string, note: string) => void;
  onFlushNote: (applicationId: string) => void;
}) {
  function shortcut(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.repeat) return;
    if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const choice = CHOICES.find((option) => option.key === event.key.toLowerCase());
    if (!choice) return;
    event.preventDefault();
    onCast(id, choice.value);
  }
  return (
    <div
      ref={rowRef}
      tabIndex={rowRef ? -1 : undefined}
      className="ballot-row relative flex flex-wrap items-start gap-x-4 gap-y-2"
      data-dark={dark || undefined}
      onKeyDown={shortcut}
    >
      <div className="ballot-description min-w-0 flex-1 basis-full">
        <p className={`font-semibold ${dark ? "deck-name text-3xl leading-tight text-white" : "text-mecg-navy"}`}>{name}</p>
        {meta && <p className={`text-sm ${dark ? "text-white/70" : "text-muted"}`}>{meta}</p>}
      </div>
      <div className="ballot-status" aria-live="polite">
        <span className="ballot-open">Voting open</span>
        <div>
          {rowStatus?.kind === "saving" && <p>Saving…</p>}
          {rowStatus?.kind === "saved" && rowStatus.message}
          {rowStatus?.kind === "hint" && rowStatus.message}
          {rowStatus?.kind === "error" && <span className={`font-semibold ${dark ? "text-danger-on-dark" : "text-danger"}`}>{rowStatus.message}</span>}
          {!rowStatus && row.vote && "Saved"}
        </div>
        {row.vote && (
          <span key={`${row.vote}-${stamped}`} className="ballot-stamp" data-vote={row.vote} data-fresh={stamped > 0 || undefined} aria-hidden="true">
            {CHOICES.find((choice) => choice.value === row.vote)?.label}
          </span>
        )}
      </div>
      <div role="group" aria-label={`Your vote on ${name}`} className="ballot-choices">
        {CHOICES.map((choice) => (
          <button
            key={choice.value}
            type="button"
            aria-pressed={row.vote === choice.value}
            aria-keyshortcuts={choice.key.toUpperCase()}
            data-choice={choice.value}
            onClick={() => onCast(id, choice.value)}
            className="ballot-choice"
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={choice.glyph} />
            </svg>
            {choice.label}
            <kbd aria-hidden="true">{choice.key.toUpperCase()}</kbd>
          </button>
        ))}
      </div>
      <p className={`w-full text-xs ${dark ? "text-white/70" : "text-muted"}`}>Tap your choice again to withdraw it.</p>
      <textarea
        rows={1}
        value={row.note}
        maxLength={NOTE_LIMIT}
        placeholder="Note for the board (optional)"
        aria-label={`Note for ${name}`}
        ref={grow}
        onInput={(event) => grow(event.currentTarget)}
        onChange={(event) => onEditNote(id, event.target.value)}
        onBlur={() => onFlushNote(id)}
        className={`min-h-11 w-full basis-full resize-none rounded-xl px-4 py-3 text-sm outline-none ${
          dark
            ? "bg-white/10 text-white placeholder:text-white/70 inset-ring inset-ring-white/20 focus:inset-ring-2 focus:inset-ring-white/40"
            : "bg-wash text-mecg-navy inset-ring inset-ring-line-strong focus:shadow-[inset_0_0_0_2px_var(--color-mecg-navy)]"
        }`}
      />
    </div>
  );
}

function ClosedBallot({ sealed }: { sealed: boolean }) {
  return (
    <div className="ballot-waiting" role="status">
      <div className="ballot-envelope-art" aria-hidden="true">
        <BallotEnvelope phase="sealed" />
      </div>
      <h2 className="deck-name">{sealed ? "Ballot sealed" : "Waiting for voting"}</h2>
      <p>{sealed ? "The next ballot will appear here when it opens." : "Keep this page open. Your ballot will appear here automatically."}</p>
    </div>
  );
}

export default function HashBallot({ votes, restoreVoterId, cycleId, stage, rules, privateQuorum, showPortrait = true }: {
  rules?: string;
  privateQuorum?: number;
  showPortrait?: boolean;
  restoreVoterId?: string;
  cycleId: string;
  stage: HashStage | "FINAL";
  votes: BallotVote[];
}) {
  const [query, setQuery] = useState("");
  const supabase = useSupabase();
  const [roster, setRoster] = useState<BallotApplicant[]>([]);
  const known = useRef(new Set<string>());
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(
    votes.map(({ application_id, vote, note }) => [application_id, { vote: vote as Vote, note: note ?? "" }]),
  ));
  const [status, setStatus] = useState<Record<string, RowStatus>>({});
  // Counts votes cast in this visit, so a stamp animates when pressed, not on every load.
  const [stamped, setStamped] = useState<Record<string, number>>({});
  const sending = useRef<Record<string, Promise<void> | undefined>>({});
  const [live, setLive] = useState<HashLive | null>(null);
  const permitted = useRef(new Set<string>());
  const [notesById, setNotesById] = useState<Record<string, Note[] | null>>({});
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const [failedHeadshots, setFailedHeadshots] = useState<Set<string>>(() => new Set());
  // Applicants that were unvoted when the filter went on; null shows everyone.
  const [unvotedSnapshot, setUnvotedSnapshot] = useState<Set<string> | null>(null);
  const [sync, setSync] = useState(LIVE_SYNC_START);
  // A list row the member was inside when the board presented that applicant.
  const [keepId, setKeepId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const presentingCardRef = useRef<HTMLDivElement>(null);
  const presentingRowRef = useRef<HTMLDivElement>(null);
  // Last server-confirmed values, so a failed save can put the vote back without losing typed text.
  const saved = useRef<Record<string, Row>>({ ...rows });
  const pending = useRef<Record<string, PendingNote>>({});
  const sequence = useRef<Record<string, number>>({});
  const lastPresented = useRef<string | null>(null);
  const seenPresenting = useRef<string | null>(null);
  // Read when the poll sees a new presenter, before the re-render can unmount the focused field.
  const typingAtSwitch = useRef(false);

  const ballotChanged = live !== null && live.stage !== stage;
  const opened = useMemo(() => openBallotIds(live, stage), [live, stage]);
  const applicants = useMemo(() => roster.filter(({ id }) => opened.has(id)), [roster, opened]);
  const voted = applicants.filter(({ id }) => rows[id].vote).length;
  const unvotedNow = useMemo(() => {
    const ids = unvotedIds(rows);
    for (const id of ids) if (!opened.has(id)) ids.delete(id);
    return ids;
  }, [rows, opened]);
  const pinnedId = pinnedBallotId(opened, live?.presentingId ?? null);
  const onBallot = applicants.find(({ id }) => id === pinnedId);
  const presentingId = onBallot?.id ?? null;
  const presentedNotes = onBallot && live?.applicationId === onBallot.id ? live.notes : undefined;
  const visible = useMemo(() => ballotList(applicants, { query, pinnedId: onBallot?.id ?? null, keepId, unvotedSnapshot, unvotedNow }), [applicants, query, onBallot?.id, keepId, unvotedSnapshot, unvotedNow]);
  const notice = liveSyncNotice(sync);
  const pinnedMatches = !!onBallot && !!query.trim() && matchesApplicantName(onBallot.name, query);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key === "/" && inputRef.current && !isTyping(event.target instanceof Element ? event.target : null)) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  // A note still waiting on its debounce is sent when the page goes away, not dropped.
  const flushRef = useRef<(applicationId: string) => void>(() => {});
  const flushAllRef = useRef(() => {});
  useEffect(() => {
    flushRef.current = (applicationId) => flushNote(applicationId);
    flushAllRef.current = () => Object.keys(pending.current).forEach((applicationId) => flushNote(applicationId, true));
  });
  useEffect(() => {
    const flushAll = () => flushAllRef.current();
    window.addEventListener("pagehide", flushAll);
    return () => {
      window.removeEventListener("pagehide", flushAll);
      flushAll();
    };
  }, []);

  // Only the live feed grants visibility. Names cached from earlier in the
  // room are not permission to display the person or their previous vote.
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    let polling = false;
    let ended = false;

    function accept(next: HashLive | null) {
      const open = openBallotIds(next, stage);
      permitted.current = open;
      for (const id of Object.keys(pending.current)) if (!open.has(id)) cancelTimer(id);
      const pinned = pinnedBallotId(open, next?.presentingId ?? null);
      if (pinned !== seenPresenting.current) {
        seenPresenting.current = pinned;
        const focused = document.activeElement;
        typingAtSwitch.current = isTyping(focused);
        const row = focused instanceof HTMLElement ? focused.closest<HTMLElement>("[data-ballot-row]")?.dataset.ballotRow : undefined;
        setKeepId(row && row === pinned ? row : null);
      }
      if (!open.size) {
        setQuery("");
        setUnvotedSnapshot(null);
      }
      setLive(next);
      return open;
    }

    function remember(candidates: BallotApplicant[]) {
      const additions = candidates.filter(({ id }) => permitted.current.has(id) && !known.current.has(id));
      if (!additions.length) return;
      const blank: Record<string, Row> = {};
      for (const { id } of additions) {
        known.current.add(id);
        if (!saved.current[id]) blank[id] = { vote: "", note: "" };
      }
      Object.assign(saved.current, blank);
      setRows((current) => ({ ...current, ...blank }));
      setRoster((current) => [...current, ...additions].sort((a, b) => a.name.localeCompare(b.name)));
    }

    async function tick() {
      if (document.visibilityState !== "visible" || polling || ended) return;
      polling = true;
      try {
        const { outcome, live: next } = await pollHashLive(client, cycleId);
        if (!active) return;
        if (!next) {
          if (outcome === "signed-out") {
            ended = true;
            accept(null);
          }
          setSync((current) => nextLiveSync(current, outcome));
          return;
        }
        const open = accept(next);
        ended = next.stage !== stage;
        // Restore a prior choice only after the facilitator reopens its
        // applicant. Don't mount an empty, tappable row while this is pending.
        if (restoreVoterId) {
          const ids = [...open].filter((id) => !known.current.has(id) && !saved.current[id]);
          if (ids.length) {
            const { data, error } = await timedHashRead(client.from("hash_votes").select("application_id,vote,note")
              .eq("cycle_id", cycleId).eq("stage", stage).eq("voter_id", restoreVoterId).in("application_id", ids));
            if (!active) return;
            if (error || !data) throw new Error("Could not restore saved choices");
            const restored: Record<string, Row> = {};
            for (const { application_id: id, vote, note } of data) {
              if (ids.includes(id)) restored[id] = { vote: vote as Vote, note: note ?? "" };
            }
            Object.assign(saved.current, restored);
            setRows((current) => ({ ...current, ...restored }));
          }
        }
        // In the usual one-presenter flow, the poll already contains the
        // opened name. Only fetch the roster for other newly opened IDs.
        if (next.presenting) remember([next.presenting]);
        if ([...open].some((id) => !known.current.has(id))) {
          const { data, error } = await timedHashRead(client.rpc("hash_ballot", { target_cycle_id: cycleId }));
          if (!active) return;
          if (error?.code === "42501" || error?.code === "28000") {
            ended = true;
            accept(null);
            setSync((current) => nextLiveSync(current, "signed-out"));
            return;
          }
          if (error || !Array.isArray(data)) throw new Error("Could not refresh the ballot");
          remember(data.filter(({ id }) => open.has(id)).map(hashBallotApplicant));
        }
        setSync((current) => nextLiveSync(current, "ok"));
      } catch {
        if (active) setSync((current) => nextLiveSync(current, "failed"));
      } finally {
        polling = false;
      }
    }
    void tick();
    const interval = window.setInterval(tick, LIVE_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [cycleId, stage, supabase, restoreVoterId]);

  useEffect(() => {
    const previous = lastPresented.current;
    if (presentingId === previous) return;
    lastPresented.current = presentingId;
    // The card's note now belongs to someone else; send what was typed for the last applicant to them.
    if (previous) flushRef.current(previous);
    // Someone mid-note or mid-search keeps their place; the card still updates above.
    if (!presentingId || typingAtSwitch.current) return;
    presentingRowRef.current?.focus({ preventScroll: true });
    const card = presentingCardRef.current;
    if (!card || !shouldScrollToPresenting(card.getBoundingClientRect(), window.innerHeight, window.scrollY)) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [presentingId]);

  function patchRow(applicationId: string, patch: Partial<Row>) {
    setRows((current) => ({ ...current, [applicationId]: { ...current[applicationId], ...patch } }));
  }

  function setRowStatus(applicationId: string, next: RowStatus) {
    setStatus((current) => ({ ...current, [applicationId]: next }));
  }

  function save(applicationId: string, vote: Vote, note: string, keepalive = false) {
    const ticket = (sequence.current[applicationId] ?? 0) + 1;
    sequence.current[applicationId] = ticket;
    setRowStatus(applicationId, { kind: "saving" });
    const isLatest = () => permitted.current.has(applicationId) && sequence.current[applicationId] === ticket;
    async function send() {
      if (!isLatest()) return;
      try {
        const response = await retryOnNetworkError(() => authorizedFetch("/api/member/hash-votes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ applicationId, cycleId, stage, vote: vote || null, note }),
          keepalive,
        }), { stillWanted: isLatest });
        const body: { ok?: boolean; error?: string } | null = await response.json().catch(() => null);
        if (!response.ok || !body?.ok) throw new Error(body?.error ?? "Could not save this vote");
        saved.current[applicationId] = { vote, note };
        if (!isLatest()) return;
        patchRow(applicationId, { vote });
        setRowStatus(applicationId, { kind: "saved", message: vote ? "Saved" : "Vote withdrawn" });
      } catch (saveError) {
        if (!isLatest()) return;
        patchRow(applicationId, { vote: saved.current[applicationId].vote });
        const message = saveError instanceof Error && !(saveError instanceof TypeError)
          ? saveError.message
          : "No connection. Check wifi and tap again.";
        setRowStatus(applicationId, { kind: "error", message });
      }
    }
    // Serialize writes for one applicant so an older network request cannot
    // arrive after a withdrawal or overwrite a newer vote.
    const request = sending.current[applicationId]?.then(send) ?? send();
    sending.current[applicationId] = request;
    void request.finally(() => {
      if (sending.current[applicationId] === request) delete sending.current[applicationId];
    });
  }

  function cancelTimer(applicationId: string) {
    window.clearTimeout(pending.current[applicationId]?.timer);
    delete pending.current[applicationId];
  }

  function cast(applicationId: string, vote: Exclude<Vote, "">) {
    if (!permitted.current.has(applicationId)) return;
    const next = rows[applicationId].vote === vote ? "" : vote;
    cancelTimer(applicationId);
    patchRow(applicationId, { vote: next });
    setStamped((current) => ({ ...current, [applicationId]: (current[applicationId] ?? 0) + 1 }));
    save(applicationId, next, rows[applicationId].note);
  }

  function editNote(applicationId: string, note: string) {
    if (!permitted.current.has(applicationId)) return;
    patchRow(applicationId, { note });
    cancelTimer(applicationId);
    const vote = rows[applicationId].vote;
    // The API stores a note only alongside a vote; the draft stays here and goes with the first tap.
    if (!vote) { setRowStatus(applicationId, { kind: "hint", message: "Note saves with your vote. Pick Yes, Unsure, or No." }); return; }
    const timer = window.setTimeout(() => {
      delete pending.current[applicationId];
      void save(applicationId, vote, note);
    }, NOTE_DEBOUNCE_MS);
    pending.current[applicationId] = { timer, vote, note };
  }

  function flushNote(applicationId: string, keepalive = false) {
    const waiting = pending.current[applicationId];
    if (!waiting) return;
    cancelTimer(applicationId);
    if (!permitted.current.has(applicationId)) return;
    save(applicationId, waiting.vote, waiting.note, keepalive);
  }

  function loadNotes(applicationId: string) {
    if (notesById[applicationId] || !supabase || !permitted.current.has(applicationId)) return;
    void pollHashLive(supabase, cycleId, applicationId).then(({ live: result }) => {
      if (!permitted.current.has(applicationId)) return;
      const notes = result?.applicationId === applicationId && openBallotIds(result, stage).has(applicationId) ? result.notes : null;
      setNotesById((current) => ({ ...current, [applicationId]: notes }));
    });
  }

  function toggleNotes(applicationId: string) {
    const opening = !openNotes[applicationId];
    setOpenNotes((current) => ({ ...current, [applicationId]: opening }));
    if (opening) loadNotes(applicationId);
  }

  const syncStatus = (
    <p role="status" className="live-sync-status">
      {notice === "reconnecting" && "Reconnecting…"}
      {notice === "session-ended" && (
        <>
          Your session ended. Reload to keep voting.{" "}
          <button type="button" onClick={() => window.location.reload()} className="min-h-11 font-semibold text-mecg-blue underline underline-offset-2">
            Reload
          </button>
        </>
      )}
    </p>
  );
  if (notice === "session-ended") return syncStatus;
  if (ballotChanged) {
    return (
      <p role="status" className="ballot-complete">
        This Hash stage has ended.{" "}
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 underline underline-offset-2">
          Reload the ballot
        </button>
      </p>
    );
  }
  if (!supabase || !applicants.length) {
    return (
      <section className="hash-ballot">
        {syncStatus}
        <ClosedBallot sealed={!!live?.sealedApplicationIds?.length && !opened.size} />
      </section>
    );
  }

  function privateTally({ id, name }: Pick<BallotApplicant, "id" | "name">) {
    if (privateQuorum === undefined) return null;
    return (
      <PrivateTally key={`private-${id}`} cycleId={cycleId} stage={stage} applicationId={id} name={name} quorum={privateQuorum} />
    );
  }
  return (
    <section className="hash-ballot">
      {syncStatus}
      <div className="ballot-progress">
        <TallyStrip caption={`Voted ${voted} of ${applicants.length}`} items={applicants.map(({ id }) => ({ id, state: rows[id].vote || "empty" }))} />
        {rules && (
          <details>
            <summary>Voting rules</summary>
            <p className="text-sm leading-6 text-muted">{rules} Every tap saves your vote automatically.</p>
          </details>
        )}
      </div>
      {onBallot && (
        <div ref={presentingCardRef} className="ballot-presenting scroll-mt-4 bg-mecg-navy text-white">
          <div key={`portrait-${onBallot.id}`} className="ballot-banner">
            {showPortrait && (failedHeadshots.has(onBallot.id) ? (
              <span
                className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-white/10 text-2xl font-semibold text-white/70"
                aria-hidden="true"
              >
                {initials(onBallot.name)}
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- authorized same-origin route
              <img
                src={`/api/admin/applications/${encodeURIComponent(onBallot.id)}/headshot`}
                alt=""
                ref={(image) => {
                  if (image?.complete && image.naturalWidth === 0) setFailedHeadshots((current) => new Set(current).add(onBallot.id));
                }}
                className="size-14 shrink-0 rounded-lg object-cover"
                onError={() => setFailedHeadshots((current) => new Set(current).add(onBallot.id))}
              />
            ))}
            <p className="text-xs font-bold tracking-label uppercase">{live?.presentingId === onBallot.id ? "Now presenting" : "Blind vote"}</p>
          </div>
          <div className="mt-4">
            <BallotRow
              key={onBallot.id}
              id={onBallot.id}
              name={onBallot.name}
              meta={onBallot.meta}
              row={rows[onBallot.id]}
              rowStatus={status[onBallot.id]}
              stamped={stamped[onBallot.id] ?? 0}
              dark
              rowRef={presentingRowRef}
              onCast={cast}
              onEditNote={editNote}
              onFlushNote={flushNote}
            />
          </div>
          {privateTally(onBallot)}
          <details
            key={onBallot.id}
            className="ballot-evidence"
            onToggle={(event) => { if (event.currentTarget.open && !presentedNotes) loadNotes(onBallot.id); }}
          >
            <summary>Grader notes{presentedNotes ? ` (${presentedNotes.length})` : ""}</summary>
            <ApplicantNotes notes={presentedNotes ?? notesById[onBallot.id]} dark />
          </details>
        </div>
      )}

      {(!onBallot || applicants.length > 1 || keepId) && (
        <div className="ballot-roster">
          <h2 className="deck-name text-2xl">{onBallot ? "Other applicants" : "Your ballot"}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-32">
              <svg
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search"
                aria-label="Search applicants"
                autoComplete="off"
                className="min-h-12 w-full rounded-xl border border-line bg-white py-3 pl-12 pr-4 text-base text-mecg-navy outline-none transition focus:border-mecg-blue focus:ring-4 focus:ring-mecg-blue/10"
              />
            </div>
            <button
              type="button"
              aria-pressed={!!unvotedSnapshot}
              disabled={!unvotedSnapshot && unvotedNow.size === 0}
              onClick={() => setUnvotedSnapshot((current) => (current ? null : unvotedNow))}
              className="ballot-filter"
            >
              Unvoted ({unvotedNow.size})
            </button>
          </div>

          <ul className="mt-3 divide-y divide-line">
            {visible.length === 0 && (pinnedMatches || query.trim() || unvotedSnapshot) && (
              <li className="rounded-xl border border-dashed border-line px-5 py-8 text-center">
                {pinnedMatches ? (
                  <p className="font-semibold text-mecg-navy">{onBallot.name} is on the ballot above.</p>
                ) : query.trim() ? (
                  <>
                    <p className="font-semibold text-mecg-navy">No applicant matches “{query.trim()}”</p>
                    <p className="mt-1 text-sm text-muted">
                      {unvotedSnapshot ? "Check the spelling, try their other name, or turn off Unvoted." : "Check the spelling or try their other name."}
                    </p>
                  </>
                ) : (
                  <p className="font-semibold text-mecg-navy">Nothing else is waiting on your vote.</p>
                )}
              </li>
            )}
            {visible.map(({ id, name, meta }) => (
              <li key={id} data-ballot-row={id} className="py-4">
                <BallotRow
                  id={id}
                  name={name}
                  meta={meta}
                  row={rows[id]}
                  rowStatus={status[id]}
                  stamped={stamped[id] ?? 0}
                  onCast={cast}
                  onEditNote={editNote}
                  onFlushNote={flushNote}
                />
                <button
                  type="button"
                  aria-expanded={!!openNotes[id]}
                  onClick={() => toggleNotes(id)}
                  className="mt-1 min-h-11 px-1 text-sm font-semibold text-mecg-blue"
                >
                  {openNotes[id] ? "Hide notes" : "Notes"}
                </button>
                {id !== onBallot?.id && privateTally({ id, name })}
                {openNotes[id] && (
                  <div className="pb-2">
                    <ApplicantNotes notes={notesById[id]} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
