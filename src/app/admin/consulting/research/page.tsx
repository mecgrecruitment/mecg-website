import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "next/navigation";
import { requireBoard } from "@/lib/auth";
import { directoryKey } from "@/lib/consulting-hub/directory-key";
import { decryptHub } from "@/lib/consulting-hub/format";
import { selectWorkspaceCycle } from "@/lib/workspace-cycle";
import WorkspaceHeader from "@/components/workspace-header";
import WorkspaceNav from "@/components/workspace-nav";
import Directory from "./directory";
import "./research.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Company research · MECG",
  robots: { index: false, follow: false },
};
export default async function Research() {
  const user = await requireBoard();
  const cycleId = await selectWorkspaceCycle(
    user.memberships,
    "WORKSPACE_ACCESS",
  );
  if (!cycleId) notFound();
  const key = directoryKey(process.env.CONSULTING_HUB_KEY);
  if (!key) notFound();
  const bundle = decryptHub(
    await readFile(path.join(process.cwd(), "content", "research.enc")),
    key,
  );
  return (
    <main className="workspace-stack mx-auto flex w-full min-w-0 max-w-7xl flex-col">
      <WorkspaceHeader
        eyebrow="Consulting · Winter 2027"
        title="Company research"
      />
      <WorkspaceNav user={user} current="/admin/consulting" cycleId={cycleId} />
      <Directory encoded={bundle.blob.toString("base64")} />
    </main>
  );
}
