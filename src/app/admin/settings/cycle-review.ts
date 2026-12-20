import { formatEasternDateTime } from "@/lib/date-time";
import { deliveryBacklog, type DeliverySummary } from "../messages/delivery-summary";
import type { RoundProgress } from "../recruitment-dashboard-data";

type Window = { status: string; opens_at: string | null; closes_at: string | null };
type Check = { label: string; detail: string; href: string; state: "review" | "info" | "unknown" };

export function questionAccess(count: number | null, failed: boolean) {
  if (failed || count === null || !Number.isSafeInteger(count) || count < 0) return "unknown";
  return count > 0 ? "frozen" : "editable";
}

// Match the public submission window. Either endpoint may be unbounded.
// These checks explain the database rules without adding launch requirements.
export function applicationWindow(cycle: Window, now: number) {
  const start = cycle.opens_at ? Date.parse(cycle.opens_at) : -Infinity;
  const end = cycle.closes_at ? Date.parse(cycle.closes_at) : Infinity;
  if (Number.isNaN(start) || Number.isNaN(end) || start >= end) return {
    accepts: false, review: true, detail: "Check the application dates.",
  };
  if (!["DRAFT", "OPEN"].includes(cycle.status)) return {
    accepts: false, review: false, detail: "The cycle has moved past applications.",
  };
  if (now > end) return { accepts: false, review: true, detail: "The application window has ended." };
  if (cycle.status === "DRAFT") return {
    accepts: false, review: !cycle.opens_at || !cycle.closes_at,
    detail: cycle.opens_at && cycle.closes_at ? "Dates set. The cycle is still a draft." :
      "Review the dates. A missing start or end leaves that boundary open.",
  };
  if (now < start) return {
    accepts: false, review: false, detail: `Applications start ${formatEasternDateTime(new Date(start))}.`,
  };
  return { accepts: true, review: !cycle.closes_at, detail: cycle.closes_at
    ? `Accepting applications until ${formatEasternDateTime(cycle.closes_at)}.`
    : "Accepting applications with no closing time." };
}

type Setup = {
  cycle: Window;
  now: number;
  questionCount: number | null;
  questionState: ReturnType<typeof questionAccess>;
  rounds: RoundProgress[] | null;
  delivery: DeliverySummary | null;
  grants: number | null;
};

export function cycleChecks({ cycle, now, questionCount, questionState, rounds, delivery, grants }: Setup): Check[] {
  const dates = applicationWindow(cycle, now);
  const unfinished = rounds?.filter((round) => !["FROZEN", "FINALIZED"].includes(round.status)) ?? [];
  const marks = questionState === "frozen" ? "Changes locked." : "Editable until the first submission.";
  const questions = questionCount === null ? "Prompts unavailable." :
    questionCount === 0 ? "No written prompts." : `${questionCount} written ${questionCount === 1 ? "prompt" : "prompts"}.`;
  const backlog = delivery && deliveryBacklog(delivery);
  const stalled = delivery?.worker?.outcome === "INTERRUPTED" || delivery?.worker?.outcome === "DEGRADED";
  return [
    {
      label: "Application window", href: "#application-window", state: dates.review ? "review" : "info", detail: dates.detail,
    },
    {
      label: "Application questions", href: "#application-questions",
      state: questionState === "unknown" || questionCount === null ? "unknown" : "info",
      detail: questionState === "unknown" ? "Submission check unavailable. Editing paused." : `${questions} ${marks}`,
    },
    {
      label: "Interviews", href: "/admin/rounds",
      state: !rounds ? "unknown" : cycle.status === "IN_PROCESS" && unfinished.length ? "review" : "info",
      detail: !rounds ? "Round status unavailable." : !rounds.length ? "No rounds configured." :
        cycle.status === "IN_PROCESS" && unfinished.length
          ? `${unfinished.length} ${unfinished.length === 1 ? "round must be frozen or finalized" : "rounds must be frozen or finalized"} before decision lock.`
          : `${rounds.length} ${rounds.length === 1 ? "round" : "rounds"} · ${rounds.reduce((n, r) => n + r.open, 0)} open evaluations.`,
    },
    {
      label: "People and access", href: "/admin/people", state: grants === null ? "unknown" : "info",
      detail: grants === null ? "Access counts unavailable." : `${grants} active role ${grants === 1 ? "assignment" : "assignments"} in this cycle.`,
    },
    {
      label: "Automated email", href: "/admin/messages?view=delivery",
      state: !delivery ? "unknown" : delivery.failed || stalled || backlog ? "review" : "info",
      detail: !delivery ? "Queue health unavailable." :
        `${delivery.failed} failed · ${delivery.due} due now.${backlog ? " Check the delivery queue." : stalled ? " Check the last worker run." : !delivery.worker ? " No worker run recorded." : ""}`,
    },
  ];
}
