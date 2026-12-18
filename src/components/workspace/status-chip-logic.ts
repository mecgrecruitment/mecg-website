// Maps workflow status values to a label, a tone and a glyph. The glyph carries
// the meaning when colour cannot (greyscale, colour-blind readers, print), and
// the tone vocabulary is deliberately small: orange is reserved for "someone
// needs to act", so a missing document uses the warning role instead.

import { applicationStatusLabel, decisionStatusLabel, evaluationStatusLabel } from "@/lib/labels";

export type ChipTone = "neutral" | "progress" | "action" | "positive" | "negative" | "warning";
export type ChipGlyph = "ring" | "half" | "dot" | "alert" | "check" | "cross" | "dash" | "pause";
export type ChipKind = "application" | "evaluation" | "decision" | "resume";

export type ChipSpec = { label: string; tone: ChipTone; glyph: ChipGlyph };

const APPLICATION: Record<string, { tone: ChipTone; glyph: ChipGlyph }> = {
  DRAFT: { tone: "neutral", glyph: "ring" },
  SUBMITTED: { tone: "neutral", glyph: "dot" },
  NEEDS_INFO: { tone: "warning", glyph: "pause" },
  ELIGIBLE: { tone: "progress", glyph: "half" },
  INVITED: { tone: "progress", glyph: "half" },
  GROUP_CASE: { tone: "progress", glyph: "half" },
  IN_PROCESS: { tone: "progress", glyph: "half" },
  FINAL_REVIEW: { tone: "action", glyph: "alert" },
  OFFERED: { tone: "positive", glyph: "check" },
  WAITLISTED: { tone: "neutral", glyph: "dash" },
  REJECTED: { tone: "negative", glyph: "cross" },
  WITHDRAWN: { tone: "neutral", glyph: "dash" },
};

const EVALUATION: Record<string, { tone: ChipTone; glyph: ChipGlyph }> = {
  DRAFT: { tone: "neutral", glyph: "ring" },
  SUBMITTED: { tone: "positive", glyph: "check" },
  LOCKED: { tone: "positive", glyph: "check" },
  SUPERSEDED: { tone: "neutral", glyph: "dash" },
  VOID: { tone: "negative", glyph: "cross" },
};

const DECISION: Record<string, { tone: ChipTone; glyph: ChipGlyph }> = {
  PENDING: { tone: "neutral", glyph: "ring" },
  APPROVED: { tone: "action", glyph: "alert" },
  LOCKED: { tone: "progress", glyph: "half" },
  RELEASED: { tone: "positive", glyph: "check" },
  SUPERSEDED: { tone: "neutral", glyph: "dash" },
};

const FALLBACK = { tone: "neutral" as ChipTone, glyph: "dot" as ChipGlyph };

export function chipSpec(kind: ChipKind, value: string): ChipSpec {
  if (kind === "resume") {
    return value === "ON_FILE"
      ? { label: "Resume on file", tone: "neutral", glyph: "check" }
      : value === "HIDDEN"
        ? { label: "Hidden for blind review", tone: "neutral", glyph: "dash" }
        : { label: "Missing resume", tone: "warning", glyph: "alert" };
  }
  const table = kind === "application" ? APPLICATION : kind === "evaluation" ? EVALUATION : DECISION;
  const label = kind === "application" ? applicationStatusLabel(value) : kind === "evaluation" ? evaluationStatusLabel(value) : decisionStatusLabel(value);
  return { label, ...(table[value] ?? FALLBACK) };
}
