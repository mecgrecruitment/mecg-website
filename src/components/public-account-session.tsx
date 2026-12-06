"use client";

import { ClerkProvider, useAuth, useClerk } from "@clerk/nextjs";
import { useEffect } from "react";

type OnSession = (signOut: (() => Promise<void>) | null) => void;

function AccountSession({ onSession }: { onSession: OnSession }) {
  const { isSignedIn } = useAuth();
  const clerk = useClerk();

  useEffect(() => {
    onSession(isSignedIn ? () => clerk.signOut({ redirectUrl: "/login" }) : null);
  }, [clerk, isSignedIn, onSession]);

  return null;
}

export default function PublicAccountSession({ onSession }: { onSession: OnSession }) {
  return <ClerkProvider prefetchUI={false}><AccountSession onSession={onSession} /></ClerkProvider>;
}
