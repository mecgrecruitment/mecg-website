// design-owner: client:MECG because this is the MECG club website under the club's own identity
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireBoard } from "@/lib/auth";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import { formatEasternDateTime } from "@/lib/date-time";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import ChatActions from "./chat-actions";

export const metadata: Metadata = { title: "Coffee chats" };

const GROUPS = [
  { status: "NEW", title: "Waiting for a member", empty: "No new requests." },
  { status: "MATCHED", title: "Matched", empty: "Nobody is matched right now." },
  { status: "DONE", title: "Done", empty: "No finished chats yet." },
  { status: "DECLINED", title: "Declined", empty: "" },
] as const;

export default async function CoffeeChatsPage() {
  const user = await requireBoard();
  const cycleId = await selectWorkspaceCycle(user.memberships, "WORKSPACE_ACCESS");
  if (!cycleId) redirect("/member");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("coffee_chat_requests")
    .select("id,name,email,uniqname,major,topics,availability,status,matched_with,created_at")
    .eq("cycle_id", cycleId)
    .order("created_at", { ascending: true });
  // Until the coffee chat migration is applied the table does not exist; say so instead of failing.
  if (error) console.error("coffee chat list failed", error);
  const requests = data ?? [];

  return (
    <main className="workspace-stack mx-auto flex max-w-5xl flex-col">
      <WorkspaceHeader
        eyebrow="Recruitment outreach"
        title="Coffee chats"
        description="Students who asked to talk with a member before applying. Pick a member, ideally in the same major, mark the request matched, and have them email the student to set a time."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/coffee-chats" />
      {error ? (
        <p role="alert" className="rounded-xl bg-mecg-orange/15 p-4 text-sm text-mecg-orange-ink inset-ring inset-ring-mecg-orange/30">
          Coffee chat requests could not be loaded. If this is new, the database update for coffee chats has not been applied yet; the Join page hides the form until it is.
        </p>
      ) : GROUPS.map((group) => {
        const rows = requests.filter((request) => request.status === group.status);
        if (group.status === "DECLINED" && !rows.length) return null;
        return (
          <section key={group.status} aria-labelledby={`chats-${group.status}`} className="rounded-xl bg-white p-5 inset-ring inset-ring-line sm:p-6">
            <h2 id={`chats-${group.status}`} className="text-xl font-semibold text-mecg-navy">{group.title} <span className="text-base font-normal text-muted tabular-nums">{rows.length}</span></h2>
            {rows.length ? (
              <ul className="mt-4 flex flex-col">
                {rows.map((request) => (
                  <li key={request.id} className="flex flex-col gap-3 border-t border-line py-4 first:border-t-0 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-semibold text-mecg-navy">{request.name}{request.major ? <span className="font-normal text-muted"> · {request.major}</span> : null}</p>
                      <p className="mt-1 text-sm"><a href={`mailto:${request.email}`} className="text-mecg-blue underline underline-offset-2">{request.email}</a>{request.uniqname ? <span className="text-muted"> · {request.uniqname}</span> : null}</p>
                      {request.topics ? <p className="mt-2 max-w-prose text-sm leading-6 text-ink">“{request.topics}”</p> : null}
                      <p className="mt-2 text-xs text-muted">
                        {request.availability ? `Free: ${request.availability} · ` : ""}Asked {formatEasternDateTime(request.created_at)}{request.matched_with ? ` · With ${request.matched_with}` : ""}
                      </p>
                    </div>
                    <ChatActions id={request.id} status={request.status} matchedWith={request.matched_with} />
                  </li>
                ))}
              </ul>
            ) : group.empty ? <p className="mt-3 text-sm text-muted">{group.empty}</p> : null}
          </section>
        );
      })}
    </main>
  );
}
