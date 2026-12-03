import localFont from "next/font/local";

// The whole site uses two faces (rush redesign, December 2026; docs/design/redo-2026-12/DIRECTION.md).
// Big Shoulders Display (SIL OFL 1.1, BIG-SHOULDERS-OFL.txt) was drawn for Chicago, where the chapter's treks
// happen; it carries display lines, page titles and figures on public pages, the applicant flow and the workspace.
export const display = localFont({
  src: "./big-shoulders-display-latin-variable.woff2",
  weight: "100 900",
  variable: "--font-display",
  display: "swap",
  fallback: ["Arial Narrow", "Roboto Condensed", "sans-serif"],
});

// Public Sans (SIL OFL 1.1, PUBLIC-SANS-OFL.txt) is a plain, very legible text face built for public-service
// sites. It carries body text and every control.
export const body = localFont({
  src: "./public-sans-latin-variable.woff2",
  weight: "100 900",
  variable: "--font-body",
  display: "swap",
  fallback: ["Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
});
