import type { Metadata } from "next";
import GroupCaseWorkspace from "./workspace";

export const metadata: Metadata = { title: "Group Case" };

export default function GroupCasePage() {
  return <GroupCaseWorkspace />;
}
