// What the applicants endpoint returns and how the browser reads it. No server imports,
// so the client bundle can use it.
import type { CommandApplicant } from "./command-logic";

export type CommandApplicantsPayload = { blind: boolean; applicants: CommandApplicant[]; truncated: boolean };

export function parseCommandApplicants(value: unknown): CommandApplicantsPayload | null {
  if (!value || typeof value !== "object") return null;
  const { blind, applicants, truncated } = value as Record<string, unknown>;
  if (typeof blind !== "boolean" || !Array.isArray(applicants)) return null;
  const clean: CommandApplicant[] = [];
  for (const entry of applicants) {
    if (!entry || typeof entry !== "object") return null;
    const { id, label, contact, hint } = entry as Record<string, unknown>;
    if (typeof id !== "string" || typeof label !== "string") return null;
    clean.push({ id, label, ...(!blind && typeof contact === "string" ? { contact } : {}), ...(typeof hint === "string" ? { hint } : {}) });
  }
  return { blind, applicants: clean, truncated: truncated === true };
}
