"use client";

import { useRef, useState } from "react";
import { requestApplicantChange, type ApplicantChange } from "./change";
import { setApplicantActionPending } from "./status-refresh";

export function useApplicantChange() {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [unknown, setUnknown] = useState(false);

  async function save(change: ApplicantChange) {
    if (inFlight.current || unknown) return false;
    inFlight.current = true;
    setApplicantActionPending(true);
    setPending(true);
    setError("");
    try {
      const result = await requestApplicantChange(change);
      if (result.kind === "saved") return true;
      if (result.kind === "unknown") setUnknown(true);
      if (result.kind === "declined") {
        setError(result.message);
        inFlight.current = false;
      }
      return false;
    } finally {
      setPending(false);
      setApplicantActionPending(false);
    }
  }

  return { pending, error, clearError: () => setError(""), save, unknown };
}

export function CheckSavedChange() {
  return <div className="message-warning" role="alert">
    <p>We couldn’t confirm this change. Reload to check what was saved before trying again.</p>
    <button className="button-secondary mt-2" type="button" onClick={() => window.location.reload()}>Reload application</button>
  </div>;
}
