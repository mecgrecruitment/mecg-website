import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { workspaceCycleFixture } from "@/lib/workspace-cycle-fixture";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  if (!url.endsWith(".tsx")) return next(url, context);
  if (["/hash-ballot.tsx", "/workspace-header.tsx", "/workspace-nav.tsx"].some((path) => url.endsWith(path))) {
    return { format: "module", shortCircuit: true, source: "export default function Stub(){return null}" };
  }
  const source = readFileSync(fileURLToPath(url), "utf8");
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  } }).outputText };
} });

test("member ballots pass only the pinned observer capability and never load a split or hidden applicant", async (t) => {
  const fixture = workspaceCycleFixture.memberships[0];
  const membership = { ...fixture, role: "MEMBER" as const, cycle: { ...fixture.cycle, hash_stage: "GROUP_CASE" } };
  let liveStage = "GROUP_CASE";
  let openApplicationIds: string[] = [];
  let quorumError: Error | null = null;
  const reads: string[] = [];
  const filters: unknown[][] = [];
  let access: { data: unknown; error: unknown } = { data: false, error: null };
  const calls: string[] = [];
  t.mock.module("@/lib/auth", { namedExports: { requireMember: async () => ({ ...workspaceCycleFixture, memberships: [membership] }) } });
  t.mock.module("@/lib/workspace-cycle", { namedExports: { selectWorkspaceMembership: async () => membership } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from(table: string) {
      assert.ok(["rush_cycles", "hash_votes"].includes(table));
      const q = {
        select: (columns: string) => { reads.push(`${table}:${columns}`); return q; },
        eq: (...filter: unknown[]) => { filters.push([table, ...filter]); return q; },
        // Settles a task later, so a read that waited for it would start after "quorum read".
        single: async () => {
          await new Promise((resolve) => setImmediate(resolve));
          reads.push("quorum read");
          return quorumError ? { data: null, error: quorumError } : { data: { hash_quorum: 12 }, error: null };
        },
        data: [{ application_id: "unopened", vote: "YES", note: "hidden" }], error: null,
      };
      return q;
    },
    async rpc(name: string, args: { target_cycle_id: string }) {
      assert.equal(args.target_cycle_id, "live-cycle");
      calls.push(name);
      if (name === "can_view_hash_live_split") return access;
      assert.equal(name, "member_hash_live");
      return { data: { stage: liveStage, presenting: null, applicationId: null, notes: [], openApplicationIds }, error: null };
    },
  }) } });
  const { default: Page } = await import("./page.tsx");
  for (const [data, error, expected] of [[false, null, undefined], [true, null, 12], [true, "failure", undefined], ["true", null, undefined]]) {
    access = { data, error };
    calls.length = 0;
    reads.length = 0;
    filters.length = 0;
    const page = await Page();
    assert.ok(page);
    const { props } = page;
    const ballot = props.children[1].props;
    assert.equal(ballot.privateQuorum, expected);
    assert.deepEqual(ballot.votes, []);
    assert.doesNotMatch(JSON.stringify(ballot), /unopened|hidden/);
    assert.deepEqual(calls, ["member_hash_live", "can_view_hash_live_split"]);
    // One batch: every read starts before the quorum read settles.
    assert.deepEqual(reads, ["hash_votes:application_id,vote,note", "rush_cycles:hash_quorum", "quorum read"]);
    assert.ok(filters.some(([table, column, value]) => table === "hash_votes" && column === "stage" && value === "GROUP_CASE"));
  }

  // The stage moved on after the membership was read. The ballot keeps the
  // membership's stage and shows none of the choices opened for another stage.
  liveStage = "SPEED_DATING";
  openApplicationIds = ["unopened"];
  const moved = await Page();
  assert.ok(moved);
  const movedBallot = moved.props.children[1].props;
  assert.equal(movedBallot.stage, "GROUP_CASE");
  assert.deepEqual(movedBallot.votes, []);
  assert.doesNotMatch(JSON.stringify(movedBallot), /unopened|hidden/);

  // A failed quorum read is an error, never a quorum of zero.
  quorumError = new Error("quorum unavailable");
  await assert.rejects(Page(), /quorum unavailable/);
  quorumError = null;

  membership.cycle.hash_stage = "APPLICATION";
  calls.length = 0;
  reads.length = 0;
  access = { data: true, error: null };
  const page = await Page();
  assert.ok(page);
  const { props } = page;
  assert.equal(props.children[1].type, "section");
  assert.deepEqual(calls, []);
  assert.deepEqual(reads, []);
});
