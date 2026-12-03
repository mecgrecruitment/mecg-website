import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";
import PortalShell from "@/components/portal-shell";
import OperationNotice from "@/components/operation-notice";
import { currentDestination } from "@/lib/auth";
import { hasClerkRuntimeConfiguration } from "@/lib/env";
import { validatedRedirect } from "./redirect";
import ClerkLoadingFallback from "./clerk-loading-fallback";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ redirect_url?: string | string[] }> }) {
  const clerkConfigured = hasClerkRuntimeConfiguration();
  if (!clerkConfigured) {
    return (
      <PortalShell
        eyebrow="Account access"
        title="Sign-in is temporarily unavailable."
        description="The authentication service is not configured on this deployment."
        centered
        compact
      >
        <OperationNotice kind="error">
          No credentials were accepted or transmitted. Contact <a href="mailto:mecg-board@umich.edu" className="underline">mecg-board@umich.edu</a> if you need immediate access.
        </OperationNotice>
      </PortalShell>
    );
  }

  const destination = await currentDestination();
  if (destination) redirect(destination);
  const { redirect_url: requestedRedirect } = await searchParams;
  const returnTo = validatedRedirect(requestedRedirect);

  return (
    <PortalShell
      eyebrow="Account access"
      title="Sign in to MECG."
      description="Use the email attached to your application or member account. We’ll send you to the right workspace."
      centered
      compact
    >
      <SignIn
        path="/login"
        routing="path"
        signUpUrl={returnTo ? `/apply?redirect_url=${encodeURIComponent(returnTo)}` : "/apply"}
        forceRedirectUrl={returnTo}
        fallbackRedirectUrl="/apply"
        // PortalShell already draws the heading and the page draws the Clerk credit, so the
        // widget ships chromeless. Values are style objects, not class names: Clerk merges
        // them into its own generated class, while a Tailwind class sits in a cascade layer
        // that Clerk's unlayered styles outrank (that is why `header: "hidden"` looked ignored).
        appearance={{
          variables: {
            colorPrimary: "#fe904d",
            colorPrimaryForeground: "#0b1428",
            borderRadius: "10px",
            fontFamily: "inherit",
          },
          options: { logoPlacement: "none" },
          elements: {
            rootBox: { width: "100%" },
            // overflow stays visible: Clerk clips the card box, which shaved the "E" off
            // "Email address" and cut the left edge of the input's focus outline.
            cardBox: { width: "100%", maxWidth: "none", border: "none", boxShadow: "none", background: "transparent", overflow: "visible" },
            card: { width: "100%", border: "none", boxShadow: "none", background: "transparent", padding: 0, margin: 0, gap: "1.5rem" },
            // Without these the form keeps Clerk's own ~400px column and sits in
            // the left half of the shell card with dead space beside it.
            main: { width: "100%" },
            form: { width: "100%" },
            header: { display: "none" },
            footer: { background: "none", boxShadow: "none", padding: 0, margin: 0 },
            footerItem: { display: "none" },
            // One line, centred on the 44px link target, instead of the text riding
            // the top of its box while the link sits 13px lower.
            footerAction: { justifyContent: "center", alignItems: "center", flexWrap: "wrap", columnGap: "0.375rem", padding: 0 },
            footerActionText: { display: "inline-flex", alignItems: "center" },
            footerActionLink: { display: "inline-flex", minHeight: "44px", alignItems: "center" },
            // A single navy ring that sits on the field's edge, replacing the global
            // offset outline stacked on Clerk's own hairline ring.
            formFieldInput: {
              minHeight: "44px",
              fontSize: "1rem",
              "&:focus, &:focus-visible": { outline: "2px solid #0b1428", outlineOffset: "0px", boxShadow: "none" },
            },
            formButtonPrimary: { minHeight: "44px", borderRadius: "999px", fontWeight: 700, textTransform: "none", letterSpacing: "normal" },
          },
        }}
        fallback={<ClerkLoadingFallback />}
      />
      <p className="mt-4 text-center text-xs text-muted">Secure authentication powered by Clerk.</p>
    </PortalShell>
  );
}
