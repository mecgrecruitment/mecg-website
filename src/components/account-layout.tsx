import { ClerkProvider } from "@clerk/nextjs";
import type { ComponentProps, ReactNode } from "react";
import SessionKeepalive from "@/components/session-keepalive";
import { hasClerkFrontendConfiguration } from "@/lib/env";

export default function AccountLayout({ children, localization }: {
  children: ReactNode;
  localization?: ComponentProps<typeof ClerkProvider>["localization"];
}) {
  if (!hasClerkFrontendConfiguration()) return children;
  return <ClerkProvider localization={localization}><SessionKeepalive />{children}</ClerkProvider>;
}
