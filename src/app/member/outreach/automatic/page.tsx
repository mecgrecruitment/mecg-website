import Link from "next/link";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import { requireBoard } from "@/lib/auth";
import { automaticList, type AutomaticList } from "@/lib/outreach/automatic";
import { Refused } from "@/lib/outreach/contract";
import { teamSession } from "@/lib/outreach/session";
import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import AutomaticQueue from "./automatic-queue";

export const dynamic = "force-dynamic";
export const metadata = { title: "Automatic emails · MECG", robots: { index: false, follow: false } };

export default async function AutomaticPage() {
  const user = await requireBoard();
  const membership = await selectWorkspaceMembership(user);
  let list: AutomaticList | null = null;
  let problem = "";
  try {
    const session = await teamSession();
    list = await automaticList(session.env, session.user);
  } catch (error) {
    if (!(error instanceof Refused)) console.error("outreach automatic page failed");
    problem = error instanceof Refused ? error.message : "The outreach database did not respond.";
  }
  return (
    <main className="workspace-stack mx-auto flex w-full min-w-0 flex-col">
      <WorkspaceHeader
        title="Automatic emails"
        eyebrow="Consulting · Outreach"
        description="Approve a company and its email sends the next business morning, highest score first."
      />
      <WorkspaceNav user={user} cycleId={membership?.cycleId ?? ""} current="/member/outreach" />
      <p>
        <Link href="/member/outreach" className="text-sm font-semibold text-mecg-navy underline">
          Back to all outreach
        </Link>
      </p>
      {list ? (
        <AutomaticQueue initial={list} />
      ) : (
        <section className="rounded-xl border border-danger/30 bg-danger-wash p-6 text-sm text-danger">
          <h2 className="text-base font-semibold">Automatic emails are unavailable</h2>
          <p className="mt-1">{problem}</p>
        </section>
      )}
    </main>
  );
}
