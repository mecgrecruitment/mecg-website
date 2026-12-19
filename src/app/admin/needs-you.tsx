"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import Link from "@/components/workspace-link";
import { TallySegments } from "@/components/tally-strip";
import type { NeedsItem } from "@/lib/admin-needs";
import { memberTaskHref, reviewTaskKey, type MemberWorkTask } from "@/app/member/work-tasks";

const hour = 60 * 60 * 1000;
const changeEvent = "mecg:needs-you-snooze";
type Snooze = [key: string, until: number];

function readSnoozes(storageKey: string): Snooze[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    const now = Date.now();
    return Array.isArray(raw) ? raw.filter((entry): entry is Snooze =>
      Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "number"
      && entry[1] > now && entry[1] <= now + hour,
    ) : [];
  } catch {
    return [];
  }
}

const emptySnapshot = () => "[]";

// The expiry reads as fresh work again even while Home is already open.
function watchSnoozes(storageKey: string, notify: () => void) {
  let timer: number;
  function refresh() {
    window.clearTimeout(timer);
    const next = Math.min(...readSnoozes(storageKey).map(([, until]) => until));
    if (Number.isFinite(next)) timer = window.setTimeout(refresh, Math.max(0, next - Date.now()));
    notify();
  }
  refresh();
  window.addEventListener("storage", refresh);
  window.addEventListener(changeEvent, refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("storage", refresh);
    window.removeEventListener(changeEvent, refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export default function NeedsYou({ cycleId, viewerId, tasks, board }: {
  cycleId: string;
  viewerId: string;
  tasks: readonly MemberWorkTask[];
  board: readonly NeedsItem[];
}) {
  const storageKey = `mecg:needs-you:${JSON.stringify([viewerId, cycleId])}`;
  const subscribe = useCallback((notify: () => void) => watchSnoozes(storageKey, notify), [storageKey]);
  const snapshot = useCallback(() => JSON.stringify(readSnoozes(storageKey)), [storageKey]);
  const snoozes = new Map(JSON.parse(useSyncExternalStore(subscribe, snapshot, emptySnapshot)) as Snooze[]);
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState<{ kind: "status" | "alert"; text: string } | null>(null);
  const items = [
    ...tasks.map((task, index) => ({
      key: `task:${task.review ? reviewTaskKey(task.review) : task.href}:${task.dueAt}`,
      href: memberTaskHref(task, cycleId),
      label: task.label,
      detail: task.detail,
      dueAt: task.dueAt,
      count: String(index + 1).padStart(2, "0"),
      action: task.action ?? "Open",
      progress: task.progress,
    })),
    // If a Board count changes, bring the updated work back into the queue.
    ...board.map((item) => ({
      ...item,
      key: `board:${item.key}:${item.count}`,
      dueAt: Infinity,
      action: "Open",
      progress: undefined,
    })),
  ];
  const visible = items.filter((item) => !snoozes.has(item.key));
  const deferred = items.filter((item) => snoozes.has(item.key));

  function changeSnooze(item: typeof items[number], snooze: boolean, now: number) {
    const until = Math.min(now + hour, item.dueAt);
    if (snooze && until <= now) {
      setNotice({ kind: "alert", text: "This task is already due." });
      return;
    }
    const updated = new Map(readSnoozes(storageKey));
    if (snooze) updated.set(item.key, until);
    else updated.delete(item.key);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify([...updated]));
    } catch {
      setNotice({ kind: "alert", text: "This browser couldn’t update the queue." });
      return;
    }
    window.dispatchEvent(new Event(changeEvent));
    setNotice({
      kind: "status",
      text: snooze
        ? until < now + hour ? "Snoozed until the task deadline in this browser." : "Snoozed for 1 hour in this browser."
        : "Returned to your queue.",
    });
    heading.current?.focus({ preventScroll: true });
  }

  return <section aria-labelledby="needs-you" className="needs-you">
    <div className="flex items-center justify-between gap-4">
      <h2 ref={heading} id="needs-you" tabIndex={-1} className="member-work-title">{items.length ? "Needs you" : "Nothing needs you right now"}</h2>
      {visible.length > 0 && <span className="text-xs text-muted">{visible.length} {visible.length === 1 ? "item" : "items"}</span>}
    </div>
    {notice && <p role={notice.kind} className={notice.kind === "alert" ? "mt-2 text-sm text-danger" : "mt-2 text-sm text-muted"}>{notice.text}</p>}
    <div className="member-task-list">
      {visible.map((item) => <div key={item.key} className="member-task needs-you-row">
        <Link href={item.href} className="needs-you-link">
          <span className="member-task-index tabular" aria-hidden="true">{item.count}</span>
          <div className="member-task-copy"><strong>{item.label}</strong><p>{item.detail}</p>{item.progress && <TallySegments items={item.progress} />}</div>
          <span className="member-task-action">{item.action}<span aria-hidden="true">→</span></span>
        </Link>
        {item.action !== "Open ballot" && <button type="button" className="button-secondary text-sm" aria-label={`Snooze ${item.label}`} onClick={() => changeSnooze(item, true, Date.now())}>Snooze</button>}
      </div>)}
      {visible.length === 0 && <p className="py-6 text-sm leading-6 text-muted">{deferred.length ? "All current items are snoozed." : "No assigned reviews, requests or incidents are waiting. Applicant queues are below."}</p>}
    </div>
    {deferred.length > 0 && (
      <details className="mt-3 border-t border-line">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Snoozed ({deferred.length})</summary>
        <ul className="divide-y divide-line">
          {deferred.map((item) => <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <Link href={item.href} className="inline-flex min-h-11 items-center text-sm font-medium underline">{item.label}</Link>
            <button type="button" className="button-secondary text-sm" aria-label={`Restore ${item.label}`} onClick={() => changeSnooze(item, false, Date.now())}>Restore</button>
          </li>)}
        </ul>
      </details>
    )}
  </section>;
}
