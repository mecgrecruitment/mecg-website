import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import { createClient } from "@/lib/supabase/server";
import { optionalWorkspaceRead, readWorkspaceRows, reportWorkspaceReadError } from "@/lib/workspace-read";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import WorkspaceRefresh from "@/components/workspace-refresh";
import { cycleStatusLabel, statusLabel } from "@/lib/labels";
import { formatEasternDateTime } from "@/lib/date-time";
import ComposeForm from "./compose-form";
import Delivery from "./delivery";
import RecentSends from "./recent-sends";
import { messagePage } from "./delivery-summary";
import MessagePages, { MESSAGE_PAGE_SIZE } from "./message-pages";

export const metadata: Metadata = { title: "Communications" };

async function Compose({ cycleId }: { cycleId: string }) {
  const supabase = await createClient();
  const counts: Record<string, number> = {};
  // Match the send endpoint without loading any addresses into the composer.
  const rows = await optionalWorkspaceRead(cycleId, "message_audience", readWorkspaceRows((after, size) => {
    const query = supabase.from("applications").select("id,status,pnms!inner(id)")
      .eq("cycle_id", cycleId).neq("status", "DRAFT").order("id").limit(size);
    return after ? query.gt("id", after) : query;
  }));
  if (!rows) return <p role="alert" className="message-warning">Couldn’t load the recipient counts. Refresh before composing a message.</p>;
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  return <ComposeForm key={cycleId} cycleId={cycleId} counts={counts} />;
}

async function History({ cycleId, page }: { cycleId: string; page: number }) {
  const supabase = await createClient();
  const start = (page - 1) * MESSAGE_PAGE_SIZE;
  const { data, error } = await supabase.from("messages")
    .select("id,kind,recipient,subject,delivered,created_at")
    .eq("cycle_id", cycleId).order("created_at", { ascending: false }).order("id")
    .range(start, start + MESSAGE_PAGE_SIZE);
  if (error && error.code !== "PGRST103") {
    reportWorkspaceReadError(error, cycleId, "message_log");
    return <p role="alert" className="message-warning">Message history is unavailable. Refresh to check recent sends before sending again.</p>;
  }
  const rows = data ?? [];
  return <section className="message-panel" aria-labelledby="message-history">
    <header>
      <h2 id="message-history">Message history</h2>
      <p>One record per recipient in this cycle.</p>
    </header>
    <ul>
      {rows.slice(0, MESSAGE_PAGE_SIZE).map((message) => (
        <li key={message.id} className="delivery-row">
          <div><strong>{message.subject}</strong><p>{statusLabel(message.kind)} · {message.recipient}</p></div>
          <div>
            <strong data-attention={!message.delivered || undefined}>{message.delivered ? "Accepted by provider" : "Send unconfirmed"}</strong>
            <p><time dateTime={message.created_at}>{formatEasternDateTime(message.created_at)}</time></p>
          </div>
        </li>
      ))}
    </ul>
    {!rows.length && <p className="message-empty">{page === 1 ? "No messages recorded for this cycle." : "No more messages on this page."}</p>}
    <MessagePages page={page} more={rows.length > MESSAGE_PAGE_SIZE} cycleId={cycleId} />
  </section>;
}

type Params = { view?: string; queue?: string; page?: string };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [user, params] = await Promise.all([requireAdmin(), searchParams]);
  const cycleId = await selectWorkspaceCycle(user.memberships, "RECRUITMENT_OPERATIONS");
  if (!cycleId || !hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS")) redirect("/admin");
  const canManage = hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  const canReadHistory = canManage || hasPermission(user.memberships, cycleId, "HASH_PANEL_ACCESS");
  const view = params.view === "history" || params.view === "delivery" ? params.view : "compose";
  if (view === "delivery" && !canManage) redirect(withWorkspaceCycle("/admin/messages", cycleId));
  const supabase = await createClient();
  const { data: cycle, error } = await supabase.from("rush_cycles").select("id,name,status").eq("id", cycleId).single();
  if (error) throw error;
  if (!cycle) redirect("/admin");

  const page = messagePage(params.page);
  const sections = [["compose", "Compose"], ["history", "History"], ...(canManage ? [["delivery", "Delivery"]] : [])];
  return (
    <main className="workspace-stack communications mx-auto flex max-w-6xl flex-col">
      <WorkspaceHeader eyebrow={`${cycle.name} · ${cycleStatusLabel(cycle.status)}`} title="Communications" action={<WorkspaceRefresh />} />
      <WorkspaceNav user={user} cycleId={cycleId} current="/admin/messages" />
      <nav aria-label="Communication sections" className="message-tabs">
        {sections.map(([key, label]) => (
          <Link key={key} href={withWorkspaceCycle(key === "compose" ? "/admin/messages" : `/admin/messages?view=${key}`, cycleId)}
            aria-current={key === view ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      {view === "compose" && <Compose cycleId={cycleId} />}
      {view === "history" && <>
        <RecentSends cycleId={cycleId} actorId={user.id} />
        {canReadHistory && <History cycleId={cycleId} page={page} />}
      </>}
      {view === "delivery" && <Delivery cycleId={cycleId} page={page} requestedQueue={params.queue} />}
    </main>
  );
}
