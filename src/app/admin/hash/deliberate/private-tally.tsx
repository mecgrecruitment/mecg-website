"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { authorizedFetch } from "@/lib/client-fetch";
import { readPrivateSplit, type LiveBallot, type VoteCounts } from "@/lib/hash-tally";
import { VoteDistribution } from "./room-ballot";
import "./room.css";

type PrivateTallyProps = LiveBallot & { name: string; quorum: number };

function Lock() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="4.5" y="10" width="15" height="11" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" />
    </svg>
  );
}

// Counts live only in this mounted dialog. No prefetch, storage, shared room
// state or background requests after dismissal, selection changes or sealing.
function TallyDialog({ name, quorum, cycleId, applicationId, stage, dismiss }: PrivateTallyProps & { dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [failure, setFailure] = useState("");

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const hide = () => { if (document.hidden) dismiss(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", dismiss);
    window.addEventListener("pagehide", dismiss);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("pagehide", dismiss);
      element.close();
    };
  }, [dismiss]);

  useEffect(() => {
    const ballot = { cycleId, applicationId, stage };
    const url = `/api/admin/hash/live/private?${new URLSearchParams(ballot)}`;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      if (controller.signal.aborted || document.hidden) return;
      const deadline = window.setTimeout(() => {
        if (controller.signal.aborted) return;
        controller.abort();
        setCounts(null);
        setFailure("The tally timed out. Close and reopen to try again.");
      }, 6000);
      try {
        const response = await authorizedFetch(url, { cache: "no-store", signal: controller.signal });
        const split = response.ok ? readPrivateSplit(await response.json(), ballot) : null;
        if (controller.signal.aborted) return;
        if (!split) {
          setCounts(null);
          setFailure(response.status === 409 ? "This ballot is no longer open." : "Private tally unavailable. Close and reopen to try again.");
          return;
        }
        setCounts(split);
        timer = window.setTimeout(refresh, 2000);
      } catch {
        if (controller.signal.aborted) return;
        setCounts(null);
        setFailure("Couldn’t refresh votes. Close and reopen to try again.");
      } finally {
        window.clearTimeout(deadline);
      }
    }
    timer = window.setTimeout(refresh, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [cycleId, applicationId, stage]);

  return (
    <dialog ref={dialog} className="room-private" aria-labelledby="private-title" aria-describedby="private-caution" onCancel={dismiss}>
      <PrivateTallySheet name={name} quorum={quorum} dismiss={dismiss} counts={counts} failure={failure} />
    </dialog>
  );
}

export function PrivateTallySheet({ name, quorum, counts, failure, dismiss }: {
  name: string;
  quorum: number;
  counts: VoteCounts | null;
  failure: string;
  dismiss: () => void;
}) {
  return (
    <>
      <div className="room-private-head">
        <span id="private-title"><Lock />Private live tally</span>
        <button type="button" onClick={dismiss} aria-label="Close private tally">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 6 12 12M6 18 18 6" />
          </svg>
        </button>
      </div>
      <div className="room-private-sheet">
        <h2>{name}</h2>
        {counts ? (
          <>
            <p className="room-seal-status" role="status">
              {counts.total} {counts.total === 1 ? "vote" : "votes"} · {counts.total >= quorum ? "Quorum met" : `${quorum} required`}
              <span className="sr-only">. {counts.yes} Yes, {counts.unsure} Unsure, {counts.no} No.</span>
            </p>
            <VoteDistribution counts={counts} />
          </>
        ) : <p className="room-private-message" role="status">{failure || "Checking live votes…"}</p>}
      </div>
      <p id="private-caution">Close before sharing your screen.</p>
    </>
  );
}

export function PrivateTally(props: PrivateTallyProps) {
  const [open, setOpen] = useState(false);
  const dismiss = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="room-private-trigger" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Lock />Private tally
      </button>
      {open && <TallyDialog {...props} dismiss={dismiss} />}
    </>
  );
}
