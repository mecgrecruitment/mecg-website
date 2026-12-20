"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

// A server refresh keeps the current route, filter controls and local drafts.
export default function WorkspaceRefresh({ label = "Refresh" }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <button type="button" className="workspace-refresh" disabled={pending} aria-busy={pending}
    onClick={() => startTransition(() => router.refresh())}>
    <svg width="17" height="17" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16.5 8A7 7 0 1 0 16 14 M16.5 3v5h-5" />
    </svg>
    <span aria-live="polite">{pending ? "Refreshing…" : label}</span>
  </button>;
}
