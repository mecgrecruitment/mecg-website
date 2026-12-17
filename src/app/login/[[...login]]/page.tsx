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
      <PortalShell title="Sign-in unavailable" compact>
        <OperationNotice kind="error">
          For help, email <a href="mailto:mecg-board@umich.edu" className="underline">mecg-board@umich.edu</a>.
        </OperationNotice>
      </PortalShell>
    );
  }

  const destination = await currentDestination();
  if (destination) redirect(destination);
  const { redirect_url: requestedRedirect } = await searchParams;
  const returnTo = validatedRedirect(requestedRedirect);

  return (
    <PortalShell compact>
      <SignIn
        path="/login"
        routing="path"
        signUpUrl={returnTo ? `/apply?redirect_url=${encodeURIComponent(returnTo)}` : "/apply"}
        forceRedirectUrl={returnTo}
        fallbackRedirectUrl="/apply"
        appearance={{
          variables: {
            colorPrimary: "#3f63af",
            colorPrimaryForeground: "#fff",
            borderRadius: "10px",
            fontFamily: "inherit",
          },
          options: { logoPlacement: "none" },
          elements: {
            rootBox: { width: "100%" },
            // overflow stays visible: Clerk clips the card box, which shaved the "E" off
            // "Email address" and cut the left edge of the input's focus outline.
            cardBox: { width: "100%", maxWidth: "none", border: "none", boxShadow: "none", background: "transparent", overflow: "visible" },
            card: { width: "100%", border: "none", boxShadow: "none", background: "transparent", padding: 0, margin: 0, gap: "1.375rem" },
            // Without these the form keeps Clerk's own ~400px column and sits in
            // the left half of the shell card with dead space beside it.
            main: { width: "100%" },
            form: { width: "100%", gap: "1rem" },
            // Clerk owns the headings so they follow the active sign-in or recovery step.
            header: { alignItems: "flex-start", textAlign: "left", gap: "0.625rem" },
            headerTitle: {
              fontFamily: "var(--font-display), var(--font-ui)",
              fontSize: "clamp(2rem, 4vw, 2.75rem)",
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: "var(--tracking-heading)",
              color: "var(--color-mecg-navy)",
            },
            headerSubtitle: { color: "var(--color-muted)", fontSize: "1rem", lineHeight: 1.5 },
            footer: { background: "none", boxShadow: "none", padding: 0, margin: 0 },
            footerItem: { display: "none" },
            footerAction: { justifyContent: "flex-start", alignItems: "center", flexWrap: "wrap", columnGap: "0.375rem", padding: 0 },
            footerActionText: { color: "var(--color-muted)" },
            footerActionLink: {
              display: "inline-flex",
              minHeight: "44px",
              alignItems: "center",
              color: "var(--color-mecg-blue)",
              fontWeight: 600,
              textDecoration: "underline",
              textUnderlineOffset: "0.2em",
            },
            formResendCodeLink: { minHeight: "44px" },
            // A single navy ring that sits on the field's edge, replacing the global
            // offset outline stacked on Clerk's own hairline ring.
            formFieldInput: {
              minHeight: "44px",
              fontSize: "1rem",
              "&:focus, &:focus-visible": { outline: "2px solid #0b1428", outlineOffset: "0px", boxShadow: "none" },
            },
            formButtonPrimary: {
              minHeight: "44px",
              borderRadius: "999px",
              background: "var(--color-mecg-orange)",
              color: "var(--color-mecg-navy)",
              fontWeight: 700,
              textTransform: "none",
              letterSpacing: "normal",
              "&:hover:not(:disabled)": { background: "var(--color-mecg-orange)", filter: "brightness(1.08)" },
            },
          },
        }}
        fallback={<ClerkLoadingFallback />}
      />
      <p className="mt-3 text-xs text-muted">Powered by Clerk</p>
    </PortalShell>
  );
}
