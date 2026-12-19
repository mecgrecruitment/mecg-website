import type { Metadata } from "next";
import SpeedDatingWorkspace from "./workspace";

export const metadata: Metadata = { title: "Speed Dating" };

export default function SpeedDatingPage() {
  return <SpeedDatingWorkspace />;
}
