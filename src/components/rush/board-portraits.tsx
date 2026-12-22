// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import type { CSSProperties } from "react";
import { BOARD } from "@/lib/site-content";

// The headshots were shot at different distances. Each entry is the zoom that brings the head to one size and where
// the eyes sit in the source (share of width, share of height), so every row shares an eyeline. A portrait with no
// entry is centred at a safe default; measure the eyes in the file when adding one.
const FRAMING: Readonly<Record<string, readonly [zoom: number, eyeX: number, eyeY: number]>> = {
  "/board/evie-price-2026.webp": [1.15, 0.49, 0.35],
  "/board/will-hernly.webp": [1.12, 0.485, 0.31],
  "/board/donny-cooney.webp": [1.19, 0.505, 0.3225],
  "/board/rahil-bhavan.webp": [1.37, 0.5225, 0.335],
  "/board/raina-vakharia-2027.webp": [1.26, 0.4925, 0.3975],
  "/board/ayaan-vaswani-2026.webp": [1.25, 0.485, 0.3375],
  "/board/giada-garzelloni.webp": [1.165, 0.4875, 0.28],
  "/board/aditya-muli-2027.webp": [1.22, 0.505, 0.445],
  "/board/owen-silverman-2027.webp": [1.46, 0.4925, 0.3825],
  "/board/zu-zu-pont-strong-2027.webp": [1.31, 0.52, 0.3975],
};
const DEFAULT_FRAMING = [1.2, 0.5, 0.36] as const;

/** The board portraits: one head size, one eyeline, each linked to LinkedIn. */
export default function BoardPortraits() {
  return (
    <ul role="list">
      {BOARD.map(({ name, role, portrait, linkedin }) => {
        const [zoom, eyeX, eyeY] = FRAMING[portrait] ?? DEFAULT_FRAMING;
        return (
          <li key={name}>
            <a className="rush-board-profile" href={linkedin} target="_blank" rel="noreferrer">
              <span className="rush-board-portrait" style={{ "--zoom": zoom, "--eye-x": eyeX, "--eye-y": eyeY } as CSSProperties}>
                <Image src={portrait} alt="" width={800} height={800} unoptimized />
              </span>
              <span className="rush-board-caption">
                <b>{name}</b>
                <small>{role}</small>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 18 18 6M8 6h10v10" />
                </svg>
              </span>
              <span className="sr-only"> on LinkedIn, opens in a new tab</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
