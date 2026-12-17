"use client";

import { useEffect, useState } from "react";

const RECOVERY_DELAY_MS = 12_000;

export default function ClerkLoadingFallback() {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), RECOVERY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!timedOut) {
    return (
      <>
        <h1 className="portal-split-title">Sign in</h1>
        <p role="status" className="mt-4 text-sm text-muted">Loading sign-in…</p>
      </>
    );
  }

  return (
    <div role="alert" className="rounded-xl bg-mecg-blue/10 p-5 text-center text-mecg-navy inset-ring inset-ring-mecg-blue/15">
      <h1 className="portal-split-title">Sign-in didn’t load</h1>
      <p className="mt-2 text-sm leading-6 text-muted">Check your connection and try again.</p>
      <div className="mt-4">
        <button type="button" onClick={() => window.location.reload()} className="button-primary">Try again</button>
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">
        For help, email <a href="mailto:mecg-board@umich.edu" className="font-semibold underline underline-offset-2">mecg-board@umich.edu</a>.
      </p>
    </div>
  );
}
