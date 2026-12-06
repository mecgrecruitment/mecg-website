import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import SessionKeepalive from "@/components/session-keepalive";
import { hasClerkFrontendConfiguration } from "@/lib/env";

export default function AccountLayout({ children }: { children: ReactNode }) {
  if (!hasClerkFrontendConfiguration()) return children;
  return <ClerkProvider><SessionKeepalive />{children}</ClerkProvider>;
}
