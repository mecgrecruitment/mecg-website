import Link from "next/link";
import { requireBoard } from "@/lib/auth";
import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import {
  getOutreachCompany,
  listOutreachCompanies,
  type OutreachCompany,
  type OutreachListResult,
} from "@/lib/outreach/fast";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import OutreachWorkspace from "./outreach-workspace";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Outreach · MECG",
  description: "Review W27 company fits, edit 3-email drafts, and manage approved outreach.",
  robots: { index: false, follow: false },
};

export default async function OutreachPage() {
  const user = await requireBoard();
  const membership = await selectWorkspaceMembership(user);
  const cycleId = membership?.cycleId ?? user.memberships.find((m) => m.active)?.cycleId ?? "";

  let initialList: OutreachListResult | null = null;
  let initialCompany: OutreachCompany | null = null;
  let loadError: string | null = null;

  try {
    // Open on the emails waiting for this person, or the review queue for everyone else.
    initialList = await listOutreachCompanies(user.id, { view: "send", page: 1, limit: 50 });
    if (initialList.sender !== user.id) {
      initialList = await listOutreachCompanies(user.id, { view: "review", page: 1, limit: 50 });
    }
    if (initialList.items.length > 0) {
      initialCompany = await getOutreachCompany(
        user.id,
        initialList.items[0].id,
        initialList.items[0].hand?.slot,
      );
    }
  } catch (error) {
    console.error("outreach.page_load_error", error);
    loadError =
      error instanceof Error ? error.message : "Unable to load outreach data from the database.";
  }

  return (
    <main className="workspace-stack mx-auto flex w-full min-w-0 flex-col">
      <WorkspaceHeader
        title="Outreach"
        eyebrow="Consulting · Winter 2027"
        description="Approve your emails, send them from the MECG Gmail, and keep track of replies."
      />
      <WorkspaceNav user={user} cycleId={cycleId} current="/member/outreach" />

      <p>
        <Link href="/member/outreach/automatic" className="text-sm font-semibold text-mecg-navy underline">
          Approve automatic emails
        </Link>
      </p>

      {loadError ? (
        <section className="rounded-xl border border-danger/30 bg-danger-wash p-6 text-sm text-danger">
          <h2 className="text-base font-semibold text-danger">Outreach database unavailable</h2>
          <p className="mt-1">{loadError}</p>
        </section>
      ) : initialList && !initialList.actorAuthorized ? (
        <section className="rounded-xl border border-warning/30 bg-warning-wash p-6 text-sm text-warning">
          <h2 className="text-base font-semibold">Board user not in outreach allowlist</h2>
          <p className="mt-1">
            You are signed in as <strong>{user.email}</strong> (user ID{" "}
            <code className="rounded bg-warning-wash px-1 py-0.5 text-xs">{user.id}</code>), which is
            not yet registered in <code>mecg_outreach.users</code>. Add this user ID to the outreach
            allowlist to view and edit companies.
          </p>
        </section>
      ) : initialList ? (
        <OutreachWorkspace initialList={initialList} initialCompany={initialCompany} />
      ) : null}
    </main>
  );
}
