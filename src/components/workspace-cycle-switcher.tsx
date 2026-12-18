"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { workspaceSwitchDestination, type WorkspaceNavFacts } from "@/lib/workspace-navigation";

type Option = { id: string; name: string; status: string; facts: Pick<WorkspaceNavFacts, "canRecruitmentOperations" | "canHashPanel" | "canManageCycle" | "isBoard" | "isOwner" | "votingOpen"> };

// Lists every cohort the person can open. A page that is not theirs in the
// chosen cohort is replaced by that cohort's home rather than an error.
export default function WorkspaceCycleSwitcher({ cycleId, cycles }: { cycleId: string; cycles: readonly Option[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  return <label className="flex flex-wrap items-center gap-3 text-sm font-semibold text-mecg-navy">
    Cohort
    <select aria-label="Cohort" className="select-control min-h-11 w-full sm:w-auto sm:max-w-sm" value={cycleId} onChange={(event) => {
      const target = cycles.find((cycle) => cycle.id === event.target.value);
      if (!target) return;
      const search = searchParams.toString();
      router.push(workspaceSwitchDestination(`${pathname}${search ? `?${search}` : ""}${window.location.hash}`, target.id, {
        ...target.facts,
        hasSpeedDatingRound: false,
        hasGroupCaseWork: false,
        isScreeningReviewer: false,
        openScreeningCount: 0,
        hasGradingEvent: false,
        leadsProject: false,
      }));
    }}>
      {cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.name} · {cycle.status}</option>)}
    </select>
  </label>;
}
