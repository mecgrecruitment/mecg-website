import localFont from "next/font/local";

// The whole site uses one face (December 2026). Funnel Sans (SIL OFL 1.1, FUNNEL-SANS-OFL.txt) is the closest
// free match to Gerstner Programm, the grotesk General Matter sets its site in: same width, single-storey g,
// squared curves. Headings use Bold with tight tracking, body text uses Regular. identity.css aliases
// --font-display to this face so display rules and body rules share one download.
export const sans = localFont({
  src: "./funnel-sans-latin-variable.woff2",
  weight: "300 800",
  variable: "--font-body",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
});
