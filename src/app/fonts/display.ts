import localFont from "next/font/local";

// The whole site uses two faces (December 5, 2026; the owner chose "simple but good" from ten rendered options).
// Schibsted Grotesk (SIL OFL 1.1, SCHIBSTED-GROTESK-OFL.txt) carries display lines, page titles and figures
// on public pages, the applicant flow and the workspace. It is set in sentence case at 800 with tight tracking.
export const display = localFont({
  src: "./schibsted-grotesk-latin-variable.woff2",
  weight: "400 900",
  variable: "--font-display",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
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
