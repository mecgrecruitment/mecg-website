// design-owner: client:MECG because docs/DESIGN.md and its token lint own this workspace identity
import { chipSpec, type ChipGlyph, type ChipKind, type ChipTone } from "./status-chip-logic";

const TONE_CLASS: Record<ChipTone, string> = {
  neutral: "bg-mecg-navy/10 text-muted",
  progress: "bg-mecg-blue/10 text-mecg-navy",
  action: "bg-mecg-orange/15 text-mecg-orange-ink",
  positive: "bg-success-wash text-success",
  negative: "bg-danger-wash text-danger",
  warning: "bg-warning-wash text-warning",
};

function Glyph({ glyph }: { glyph: ChipGlyph }) {
  // 12px marks drawn on currentColor: shape alone distinguishes the states.
  const common = { width: 12, height: 12, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", strokeWidth: 1.75, "aria-hidden": true, className: "shrink-0" } as const;
  switch (glyph) {
    case "ring":
      return <svg {...common}><circle cx="6" cy="6" r="4" /></svg>;
    case "half":
      return <svg {...common}><circle cx="6" cy="6" r="4" /><path d="M6 2a4 4 0 0 1 0 8z" fill="currentColor" stroke="none" /></svg>;
    case "dot":
      return <svg {...common}><circle cx="6" cy="6" r="2.25" fill="currentColor" stroke="none" /></svg>;
    case "alert":
      return <svg {...common}><path d="M6 1.75 11 10.25H1z" strokeLinejoin="round" /><path d="M6 5v2.4M6 8.9v.1" strokeLinecap="round" /></svg>;
    case "check":
      return <svg {...common}><path d="m2.5 6.25 2.5 2.5 4.5-5.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case "cross":
      return <svg {...common}><path d="m3 3 6 6M9 3 3 9" strokeLinecap="round" /></svg>;
    case "dash":
      return <svg {...common}><path d="M2.5 6h7" strokeLinecap="round" /></svg>;
    case "pause":
      return <svg {...common}><path d="M4.25 2.5v7M7.75 2.5v7" strokeLinecap="round" /></svg>;
  }
}

/**
 * A workflow status as label + glyph + tone. The glyph repeats what the colour
 * says, so the chip reads the same in greyscale. Orange means "needs action"
 * and nothing else.
 */
export default function StatusChip({ kind = "application", value }: { kind?: ChipKind; value: string }) {
  const spec = chipSpec(kind, value);
  return (
    <span data-tone={spec.tone} className={`status-chip inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold leading-none ${TONE_CLASS[spec.tone]}`}>
      <Glyph glyph={spec.glyph} />
      {spec.label}
    </span>
  );
}
