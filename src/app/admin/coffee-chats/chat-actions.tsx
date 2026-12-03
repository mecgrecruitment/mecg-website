"use client";

import { useState } from "react";
import { useAction } from "@/lib/use-action";

// Match a request to a member, mark it done, or send it back. One small form per request.
export default function ChatActions({ id, status, matchedWith }: { id: string; status: string; matchedWith: string | null }) {
  const [member, setMember] = useState(matchedWith ?? "");
  const { pending, error, run } = useAction("/api/admin/coffee-chats", "Could not update this request.");
  const set = (next: string) => run({ id, status: next, matchedWith: member });

  return (
    <div className="flex shrink-0 flex-col gap-2 sm:w-64">
      {status === "NEW" ? (
        <form onSubmit={(event) => { event.preventDefault(); void set("MATCHED"); }} className="flex gap-2">
          <label className="sr-only" htmlFor={`member-${id}`}>Member taking this chat</label>
          <input id={`member-${id}`} value={member} onChange={(event) => setMember(event.target.value)} maxLength={120} required placeholder="Member's name" className="field-control min-h-11 flex-1 text-sm" />
          <button type="submit" disabled={pending} className="button-primary text-sm">Match</button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {status === "MATCHED" ? <button type="button" disabled={pending} onClick={() => set("DONE")} className="button-primary text-sm">Mark done</button> : null}
        {status !== "NEW" ? <button type="button" disabled={pending} onClick={() => set("NEW")} className="button-secondary text-sm">Move back to waiting</button> : null}
        {status === "NEW" ? <button type="button" disabled={pending} onClick={() => set("DECLINED")} className="button-secondary text-sm">Decline</button> : null}
      </div>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
