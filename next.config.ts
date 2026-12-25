import type { NextConfig } from "next";

// Next 16 inlines its runtime bootstrap and React's flight payload as inline
// <script> tags, and nonces would force every page to render dynamically
// (see node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
// This is the documented no-nonce policy: 'unsafe-inline' for scripts and
// styles. External sources remain limited to the exact services the browser
// uses, so an injected script cannot load code from an arbitrary host into
// /admin, where applicant free text is rendered back.
const supabaseOrigin = (() => {
  const url = process.env.NEXT_PUBLIC_MECG_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    return url ? new URL(url).origin : "https://*.supabase.co";
  } catch {
    return "https://*.supabase.co";
  }
})();

const clerkOrigin = (() => {
  // A build that ships Clerk to the browser must put Clerk's origin in the
  // CSP. Falling back to null here produced a green build whose CSP blocked
  // every Clerk script, so sign-in failed with nothing in the logs.
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return null;
  const issuer = process.env.CLERK_ISSUER;
  if (!issuer) throw new Error("CLERK_ISSUER is required whenever NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is set, otherwise the CSP omits Clerk and sign-in silently fails.");
  try {
    return new URL(issuer).origin;
  } catch {
    throw new Error(`CLERK_ISSUER must be an absolute URL, received: ${issuer}`);
  }
})();

const clerkScriptSources = clerkOrigin
  ? ` ${clerkOrigin} https://challenges.cloudflare.com https://*.protect.clerk.com`
  : "";
const clerkConnectSources = clerkOrigin
  ? ` ${clerkOrigin} https://*.protect.clerk.com:*`
  : "";
const clerkFrameSources = clerkOrigin
  ? " https://challenges.cloudflare.com https://*.protect.clerk.com"
  : "";
const clerkImageSources = clerkOrigin ? " https://img.clerk.com" : "";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}${clerkScriptSources}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data:${clerkImageSources}`,
  "font-src 'self'",
  // The apply form uploads resumes straight to Supabase Storage from the browser.
  `connect-src 'self' ${supabaseOrigin}${clerkConnectSources}`,
  `worker-src 'self' blob:`,
  // The admin dossier renders resumes in a same-origin iframe.
  `frame-src 'self'${clerkFrameSources}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Browsers otherwise rewrite the local http:// dev server to https://,
  // which breaks assets and makes browser smoke tests report false failures.
  ...(process.env.NODE_ENV === "production" && process.env.E2E_LOCAL_HTTP !== "1" ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  experimental: {
    // Next 16 routes unmatched URLs outside the normal layout tree. A global
    // boundary guarantees the branded, accessible 404 is used there too.
    globalNotFound: true,
    // A workspace link fetches its whole page on hover (workspace-link.tsx). Reuse
    // that copy for 30 seconds, not the default five minutes, so a click never
    // shows grading data much older than the hover that loaded it.
    staleTimes: { static: 30 },
    // Lets a Link opt into a full prefetch on hover or touch (unstable_dynamicOnHover).
    dynamicOnHover: true,
  },
  // The private preview service can opt in its exact hostname for dev assets and HMR.
  allowedDevOrigins: ["127.0.0.1", ...(process.env.MECG_PREVIEW_HOST ? [process.env.MECG_PREVIEW_HOST] : [])],
  // pdfjs-dist loads its worker as a real file at runtime. Bundled into a server
  // chunk that file does not exist, so every resume upload died with
  // "Setting up fake worker failed: Cannot find module .../pdf.worker.mjs",
  // surfaced to applicants as "The uploaded file is not a valid PDF."
  // Keeping it external makes Node resolve it from node_modules as it expects.
  serverExternalPackages: ["pdfjs-dist"],
  // pdf.mjs loads its worker through a runtime import that output-file tracing
  // cannot discover. Include it in each serverless route that parses PDFs;
  // otherwise deployments contain pdf.mjs but omit pdf.worker.mjs.
  outputFileTracingIncludes: {
    "/api/member/outreach/packet": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/apply/resume/finalize": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    // Case-study share images render per request and read these through fs (src/lib/og-frame.tsx).
    "/work/[slug]/opengraph-image": ["./src/app/fonts/*.ttf", "./public/mecg/chapter-presentation-2026.jpeg"],
    // The board consulting hub reads its encrypted bundle from disk at request time.
    "/admin/consulting": ["./content/consulting-hub.enc"],
    "/admin/consulting/**": ["./content/consulting-hub.enc"],
    "/admin/consulting/research": ["./content/research.enc"],
  },
  // Resized photos are kept for a month instead of four hours. Image URLs carry the
  // deployment id, so a replaced photo still shows up with the deploy that ships it.
  images: { minimumCacheTTL: 60 * 60 * 24 * 31 },
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/about", destination: "/team", permanent: true },
      { source: "/socials", destination: "/contact#socials", permanent: true },
    ];
  },
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy", value: contentSecurityPolicy },
    ];
    return [
      { source: "/:path*", headers: securityHeaders },
      // Standalone HTML from the board consulting hub runs in an opaque sandboxed
      // origin (the route sets the same policy), so its scripts cannot use the
      // board session. Listed after the site-wide rule so it wins for these paths.
      {
        source: "/admin/consulting/file/:id/:name(.*\\.html)",
        headers: [{ key: "Content-Security-Policy", value: `${contentSecurityPolicy}; sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads` }],
      },
      {
        source: "/:workspace(admin|member|applicant)/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
    ];
  },
};

export default nextConfig;
