import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import type { HashRoomTally } from "@/lib/hash-tally";

// Load the actual server-rendered cells without a Next server or a live cycle.
type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, next: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };
registerHooks({ load(url, context, next) {
  if (!url.endsWith(".tsx")) return next(url, context);
  if (url.endsWith("/workspace-link.tsx")) return { format: "module", shortCircuit: true, source: "export default function Link({children}) {return children;}" };
  const source = readFileSync(fileURLToPath(url), "utf8");
  return { format: "module", shortCircuit: true, source: ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText };
} });

const tally: HashRoomTally = { application_id: "one", yes_count: 14, no_count: 5, unsure_count: 3, total_votes: 22, quorum: 18, outcome: "OFFER" };

test("upcoming, open and sealed board cells each explain the next action without displaying a split", async () => {
  const { MemberVote } = await import("./member-vote.tsx");
  for (const [outcome, expected] of [["WAITING", "Waiting for"], ["BLIND", "Ready to seal"], ["SEALED", "Awaiting reveal"]]) {
    const html = renderToStaticMarkup(MemberVote({ tally: { ...tally, outcome } }));
    assert.ok(html.includes(expected));
    assert.doesNotMatch(html, /vote-bar|vote-outcome|63\.6%|14|Offer/);
  }
});

test("the revealed counts follow the bar order and compare Yes with the pass threshold", async () => {
  const { MemberVote } = await import("./member-vote.tsx");
  const html = renderToStaticMarkup(MemberVote({ tally }));
  assert.match(html, /63\.6% Yes.*60% required/);
  assert.match(html, /data-vote="YES".*data-vote="UNSURE".*data-vote="NO".*left:60%/);
  assert.match(html.replace(/<[^>]+>/g, ""), /14 Yes · 3 Unsure · 5 No/);
});

test("the room launcher counts sealed ballots separately from open and revealed ones", async () => {
  const { default: HashRoomLaunch } = await import("./room-launch.tsx");
  const ballots = ["WAITING", "BLIND", "SEALED", "SEALED", "OFFER", "REJECT", "OFFER"].map((outcome, index) =>
    ({ ...tally, application_id: String(index), outcome }));
  const text = renderToStaticMarkup(HashRoomLaunch({ cycleId: "cycle", stage: "FINAL", ballots })).replace(/<[^>]+>/g, "");
  assert.match(text, /Waiting to open1Voting open1Sealed2Revealed3/);
});
