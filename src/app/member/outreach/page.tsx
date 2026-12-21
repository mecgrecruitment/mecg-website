import { pack } from "@/lib/outreach/wire";
import { notFound } from "next/navigation";
import { teamSession } from "@/lib/outreach/session";
import { readWorkspace } from "@/lib/outreach/workspace";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import Desk from "./desk";
import "./outreach.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Outreach · MECG",
  description: "Review company research, approve outreach and track consulting projects.",
  robots: { index: false, follow: false },
};
export default async function Outreach() {
  const session = await teamSession(false).catch(() => null);
  if (!session) notFound();
  const { user, membership, env, verified } = session;
  const space = verified ? pack(await readWorkspace(env, user)) : null;
  return (
    <main className="workspace-stack mx-auto flex w-full min-w-0 flex-col">
      <WorkspaceHeader title="Outreach" eyebrow="Consulting · Winter 2027" />
      <WorkspaceNav user={user} cycleId={membership.cycleId} current="/member/outreach" />
      {space ? (
        <Desk initial={space} />
      ) : (
        <section className="ow">
          <h2>Verify your university account</h2>
          <p>Sign in with the Google account on the outreach allowlist.</p>
          <a className="ow-button ow-primary" href="/api/member/outreach/identity">
            Continue with Google
          </a>
        </section>
      )}
      <noscript>Enable JavaScript to review and edit the company pipeline.</noscript>
    </main>
  );
}
