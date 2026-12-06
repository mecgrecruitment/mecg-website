"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import type { CSSProperties } from "react";
import { body, display } from "./fonts/display";

// A global error replaces the root layout, so globals.css is unavailable here.
const colors = {
  navy: "#0b1428",
  orange: "#fe904d",
  orangeInk: "#a83e0b",
  paper: "#eff3fb",
  white: "#ffffff",
} as const;

const pageStyle: CSSProperties = {
  alignItems: "center",
  background: colors.paper,
  color: colors.navy,
  display: "flex",
  fontFamily: 'var(--font-body), "Segoe UI", Helvetica, Arial, sans-serif',
  justifyContent: "center",
  margin: 0,
  minHeight: "100vh",
  padding: "32px 24px",
};

const panelStyle: CSSProperties = {
  background: colors.white,
  borderRadius: "28px",
  boxShadow: "0 24px 80px rgba(11, 20, 40, 0.09), inset 0 0 0 1px rgba(11, 20, 40, 0.05)",
  maxWidth: "560px",
  padding: "36px",
  width: "100%",
};

const actionStyle: CSSProperties = {
  alignItems: "center",
  border: 0,
  borderRadius: "999px",
  cursor: "pointer",
  display: "inline-flex",
  font: "inherit",
  fontWeight: 600,
  justifyContent: "center",
  minHeight: "44px",
  padding: "12px 24px",
  textDecoration: "none",
};

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body style={pageStyle}>
        <title>MECG could not load</title>
        <main style={panelStyle}>
          <p
            style={{
              color: colors.orangeInk,
              fontSize: "14px",
              fontWeight: 600,
              margin: 0,
            }}
          >
            Something went wrong
          </p>
          <h1 style={{ fontFamily: 'var(--font-display), "Helvetica Neue", Arial, sans-serif', fontSize: "48px", fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1, margin: "12px 0 0" }}>
            MECG could not load this page.
          </h1>
          <p style={{ color: "rgba(11, 20, 40, 0.68)", lineHeight: 1.7, margin: "16px 0 0" }}>
            The problem may be temporary. Try again, or return to the public site.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", marginTop: "28px" }}>
            <button
              type="button"
              onClick={reset}
              style={{ ...actionStyle, background: colors.orange, color: colors.navy }}
            >
              Try again
            </button>
            <a
              href="/home"
              style={{
                ...actionStyle,
                boxShadow: "inset 0 0 0 1px rgba(11, 20, 40, 0.18)",
                color: colors.navy,
              }}
            >
              Back to site
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
