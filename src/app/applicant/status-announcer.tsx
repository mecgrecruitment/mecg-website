"use client";

// design-owner: client:MECG because this is a screen-reader-only live region with no visual styling of its own.
import { useState } from "react";

export function useStatusAnnouncement(status: string) {
  const [seen, setSeen] = useState(status);
  const [message, setMessage] = useState("");
  if (status !== seen) {
    setSeen(status);
    setMessage(`Your application status changed: ${status}`);
  }
  return message;
}

// Kept outside the per-application branches: a live region only announces changes
// made after it mounted, and a released decision unmounts the refresh control.
export default function StatusAnnouncer({ status }: { status: string }) {
  return <p role="status" className="sr-only">{useStatusAnnouncement(status)}</p>;
}
