"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export default function ContinueReviewing() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button type="button" className="button-secondary" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      {pending ? "Checking the queue…" : "Continue reviewing"}
    </button>
  );
}
