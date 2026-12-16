export type HashOutcome = "PENDING" | "OFFER" | "REJECT";

// The same rule rush.hash_passes applies, so the UI can label a row without a
// second round trip. The SQL stays the source of truth for a binding tally.
// A pass is 60% Yes of everyone who voted; Unsure counts against, like a tie.
export function hashOutcome(quorum: number, yes: number, no: number, totalVotes: number): HashOutcome {
  if (totalVotes < quorum) return "PENDING";
  return totalVotes > 0 && yes * 5 >= totalVotes * 3 ? "OFFER" : "REJECT";
}

// Truncate at one decimal so a near miss never displays as a passing 60%.
export function hashYesPercent(yes: number, total: number) {
  return total > 0 ? Math.floor((yes * 1000) / total) / 10 : 0;
}

export type HashRoomTally = {
  application_id: string;
  yes_count: number;
  no_count: number;
  unsure_count: number;
  total_votes: number;
  quorum: number;
  outcome: string;
};

export function revealedHashOutcome(tally?: Pick<HashRoomTally, "outcome">): HashOutcome {
  return tally?.outcome === "OFFER" || tally?.outcome === "REJECT" ? tally.outcome : "PENDING";
}

export type RoomTally = {
  applicationId: string;
  yes: number;
  no: number;
  unsure: number;
  total: number;
  quorum: number;
  outcome: "WAITING" | "BLIND" | "SEALED" | "OFFER" | "REJECT";
};

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Seal and reveal return the same fields. Never pass through an old RPC's
// directions, extra fields, or a partial result as confirmation of a seal.
export function readRoomTally(value: unknown): RoomTally | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { applicationId, yes, no, unsure, total, quorum, outcome } = value as Record<string, unknown>;
  if (typeof applicationId !== "string" || !applicationId.trim()
    || !isCount(yes) || !isCount(no) || !isCount(unsure) || !isCount(total) || !isCount(quorum) || !quorum) return null;
  if (outcome === "OFFER" || outcome === "REJECT") {
    if (yes + no + unsure !== total || hashOutcome(quorum, yes, no, total) !== outcome) return null;
  } else {
    if (outcome !== "WAITING" && outcome !== "BLIND" && outcome !== "SEALED") return null;
    if (yes || no || unsure || (outcome === "WAITING" && total) || (outcome === "SEALED" && total < quorum)) return null;
  }
  return { applicationId, yes, no, unsure, total, quorum, outcome };
}

export function roomTallyFromRow(value: unknown): RoomTally | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return readRoomTally({
    applicationId: row.application_id, yes: row.yes_count, no: row.no_count,
    unsure: row.unsure_count, total: row.total_votes, quorum: row.quorum, outcome: row.outcome,
  });
}

export const HASH_STAGES = ["APPLICATION", "SPEED_DATING", "GROUP_CASE"] as const;
export type HashStage = (typeof HASH_STAGES)[number];

export type LiveBallot = { cycleId: string; applicationId: string; stage: HashStage | "FINAL" };
export type VoteCounts = Pick<RoomTally, "yes" | "unsure" | "no" | "total">;

// Keep the private read independent from the blind room validator. Do not
// forward any other fields or display counts from an earlier selection.
export function readPrivateSplit(value: unknown, ballot: LiveBallot): (LiveBallot & VoteCounts) | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { cycleId, applicationId, stage, yes, unsure, no, total } = value as Record<string, unknown>;
  if (cycleId !== ballot.cycleId || applicationId !== ballot.applicationId || stage !== ballot.stage
    || !isCount(yes) || !isCount(unsure) || !isCount(no) || !isCount(total)
    || yes + unsure + no !== total) return null;
  return { cycleId, applicationId, stage: ballot.stage, yes, unsure, no, total };
}

export type RoomSnapshot = {
  stage: HashStage | "FINAL" | null;
  presentingId: string | null;
  tally: RoomTally[];
};

// The server-rendered room and its later polls use the same atomic snapshot.
// Reject the entire update if it could associate a wrong tally with a person.
export function readRoomSnapshot(value: unknown): RoomSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { stage: rawStage, presentingId, tally: rows } = value as Record<string, unknown>;
  const stage = rawStage === null || rawStage === "FINAL" ? rawStage : HASH_STAGES.find((candidate) => candidate === rawStage);
  if (stage === undefined || (presentingId !== null && typeof presentingId !== "string")
    || !Array.isArray(rows) || (stage === null && rows.length)) return null;
  const tally: RoomTally[] = [];
  const seen = new Set<string>();
  for (const item of rows) {
    const row = roomTallyFromRow(item);
    if (!row || seen.has(row.applicationId)) return null;
    seen.add(row.applicationId);
    tally.push(row);
  }
  return { stage, presentingId, tally };
}

// A stage hash moves applicants between pipeline stages before the final vote.
// These mirror the rules in rush.open_hash_stage and rush.apply_stage_hash_result
// so the UI can name the ballot and the next stage; the SQL stays the source of
// truth for who may vote and where a YES actually sends someone.
export const HASH_STAGE_RULES: Record<HashStage, { ballot: readonly string[]; pass: string; voterRoles: readonly string[] }> = {
  APPLICATION: { ballot: ["SUBMITTED", "ELIGIBLE"], pass: "INVITED", voterRoles: ["BOARD", "RECRUITMENT_COMMITTEE", "OWNER"] },
  SPEED_DATING: { ballot: ["INVITED"], pass: "GROUP_CASE", voterRoles: ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"] },
  GROUP_CASE: { ballot: ["GROUP_CASE"], pass: "IN_PROCESS", voterRoles: ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"] },
};

// Match rush.current_hash_stage, including stale stage fields on closed cycles.
export function currentHashStage(cycle: { hash_stage: string | null; status: string }): HashStage | "FINAL" | null {
  if (cycle.status === "DECISION_LOCK") return "FINAL";
  if (cycle.status !== "OPEN" && cycle.status !== "IN_PROCESS") return null;
  return cycle.hash_stage && HASH_STAGES.some((stage) => stage === cycle.hash_stage) ? (cycle.hash_stage as HashStage) : null;
}

export function canVoteInStage(role: string, stage: HashStage | "FINAL") {
  return stage === "FINAL" || HASH_STAGE_RULES[stage].voterRoles.includes(role);
}
