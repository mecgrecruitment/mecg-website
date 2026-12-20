"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { notificationReceipt, notificationStatusMessage } from "./retry-receipt";

type RetryState = "ready" | "confirm" | "sending" | "unconfirmed" | "checking" | "finished";

export default function RetryButton({ notificationId, expectedAttempt, recipient }: { notificationId: string; expectedAttempt: number; recipient: string }) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [state, setState] = useState<RetryState>("ready");
  const [message, setMessage] = useState("");
  const busy = state === "sending" || state === "checking";

  async function retry() {
    if (state !== "confirm" || inFlight.current) return;
    inFlight.current = true;
    setState("sending");
    setMessage("Requesting a retry for this email…");
    try {
      const { response, body } = await fetchJsonWithTimeout("/api/admin/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notificationId, expectedAttempt }),
      }, 15_000, authorizedFetch);
      if (response.status === 409) {
        setMessage("This email changed. Check its status before trying again.");
        setState("unconfirmed");
        return;
      }
      const receipt = response.ok ? notificationReceipt(body, notificationId) : null;
      if (!receipt || receipt.status === "UNCONFIRMED" || receipt.status === "NOT_DUE") {
        setState("unconfirmed");
        setMessage(notificationStatusMessage(receipt?.status ?? "UNCONFIRMED"));
        return;
      }
      setMessage(notificationStatusMessage(receipt.status));
      setState("finished");
      router.refresh();
    } catch {
      setState("unconfirmed");
      setMessage(notificationStatusMessage("UNCONFIRMED"));
    } finally {
      inFlight.current = false;
    }
  }

  async function checkStatus() {
    if (busy) return;
    setState("checking");
    try {
      const { response, body } = await fetchJsonWithTimeout(`/api/admin/notifications?notificationId=${encodeURIComponent(notificationId)}`, { method: "GET", cache: "no-store" }, 10_000, authorizedFetch);
      const receipt = response.ok ? notificationReceipt(body, notificationId) : null;
      if (!receipt) throw new Error("Unconfirmed status");
      setMessage(notificationStatusMessage(receipt.status) + (receipt.status === "FAILED" ? " This read does not confirm whether the earlier retry has finished. Check again before another send." : ""));
      // A negative read is not proof that an earlier uncertain write cannot commit.
      setState(receipt.status === "SENT" ? "finished" : "unconfirmed");
      router.refresh();
    } catch {
      setState("unconfirmed");
      setMessage("Current status is unavailable. No new send was attempted. Check again later.");
    }
  }

  return <div className="notification-retry">
    {state === "ready" ? (
      <button type="button" className="button-secondary" onClick={() => setState("confirm")}>Retry email</button>
    ) : state === "confirm" || state === "sending" ? (
      <div className="delivery-retry-review">
        <p>Send the same email to <strong>{recipient}</strong> again?</p>
        <button type="button" className="button-primary" disabled={busy} onClick={retry}>
          {state === "sending" ? "Requesting retry…" : "Confirm retry"}
        </button>
        <button type="button" className="button-secondary" disabled={busy} onClick={() => setState("ready")}>Cancel</button>
      </div>
    ) : state !== "finished" && (
      <button type="button" className="button-secondary" disabled={busy} onClick={checkStatus}>
        {state === "checking" ? "Checking…" : "Check email status"}
      </button>
    )}
    <p role="status" aria-live="polite">{message}</p>
  </div>;
}
