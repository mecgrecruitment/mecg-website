"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Pulls a fresh count every few seconds while the screen is showing. No controls: it runs on a projector.
export default function KioskRefresh() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5_000);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
