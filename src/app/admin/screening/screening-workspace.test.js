import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

registerHooks({ load(url, context, next) {
  const path = url.split("?")[0];
  if (!path.endsWith(".tsx")) return next(url, context);
  return { format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(fileURLToPath(path), "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText };
} });

const batch = {
  id: "batch", status: "DRAFT", releasedAt: null,
  approved: 1, pending: 1, rejected: 0, assigned: 6, submitted: 0, packets: 2, reviewsPerApplication: 3,
  reviewers: [
    { id: "r1", name: "Synthetic reader A", capacity: 100, assigned: 2, submitted: 0 },
    { id: "r2", name: "Synthetic reader B", capacity: 100, assigned: 2, submitted: 0 },
    { id: "r3", name: "Synthetic reader C", capacity: 100, assigned: 2, submitted: 0 },
  ],
};
const queue = [{ id: "p2", code: "APP-002", status: "PENDING", applicantName: "Synthetic applicant", content: { responses: [{ question: "Why consulting?", answer: "Synthetic packet approval content" }] } }];
const closedReaders = batch.reviewers.map((reader) => ({ ...reader, submitted: 2 }));
const frozen = { status: "FROZEN", approved: 2, pending: 0, submitted: 6, reviewers: closedReaders };
const rankingSlot = createElement("section", null, "Synthetic ranking slot");
const applicationsSlot = createElement("p", null, "Synthetic applications slot");

async function markup(t, changes, { canRelease = true, ...props } = {}) {
  // Keep the real component and mutation hook; only supply the absent Next router.
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  const { default: Controls } = await import("./screening-controls.tsx");
  return renderToStaticMarkup(createElement(Controls, {
    cycleId: "cycle", members: [], submittedCount: 2, batch: { ...batch, ...changes }, canRelease, queue,
    ranking: rankingSlot, applications: applicationsSlot, ...props,
  }));
}

test("pending packet approval focuses the approval phase and withholds distribution", async (t) => {
  const html = await markup(t, {});
  assert.match(html, /Synthetic packet approval content/);
  assert.match(html, /Approve redactions \(1\)/);
  assert.doesNotMatch(html, /<button[^>]*>\s*Assign readers and open review/);
  assert.doesNotMatch(html, /Close review and rank|Release internal ranking to Board|Synthetic ranking slot/);
});

test("a reader enrolled in the batch sees a withheld state, not the approval queue", async (t) => {
  const html = await markup(t, { packets: 0 }, { queue: [], packetsHidden: true });
  assert.match(html, /withheld from you because you are a reader/);
  assert.doesNotMatch(html, /Approve redactions \(/);
});

test("approved draft makes distribution available before tracking", async (t) => {
  const html = await markup(t, { pending: 0, approved: 2 }, { queue: [] });
  assert.match(html, /<button[^>]*>\s*Assign readers and open review/);
  assert.match(html, /capacity 300 reads/);
  assert.doesNotMatch(html, /Close review and rank|Release internal ranking to Board/);
});

test("distribution is blocked with a reason when reader capacity cannot cover the reads", async (t) => {
  const small = batch.reviewers.map((reader) => ({ ...reader, capacity: 1 }));
  const html = await markup(t, { pending: 0, approved: 2, reviewers: small }, { queue: [] });
  assert.match(html, /<button[^>]*disabled=""[^>]*>\s*Assign readers and open review/);
  assert.match(html, /Readers can take 3 reads in total; 6 are needed/);
});

test("late submissions are surfaced with the recovery that is still possible", async (t) => {
  const draft = await markup(t, {}, { lateCount: 2 });
  assert.match(draft, /2 applications were submitted after this batch was created[^<]*Start over to include them/);
});

test("late submissions after the first review explain they cannot join", async (t) => {
  const started = await markup(t, { status: "PUBLISHED", approved: 2, pending: 0, submitted: 1 }, { lateCount: 1 });
  assert.match(started, /1 application was submitted after[^<]*cannot join after reviews have been submitted/);
});

test("open review leads with remaining work sorted by outstanding reads", async (t) => {
  const reviewers = [
    { id: "r1", name: "Alpha", capacity: 100, assigned: 2, submitted: 2 },
    { id: "r2", name: "Bravo", capacity: 100, assigned: 2, submitted: 1 },
    { id: "r3", name: "Charlie", capacity: 100, assigned: 2, submitted: 0 },
    { id: "r4", name: "Delta", capacity: 100, assigned: 0, submitted: 0 },
  ];
  const html = await markup(t, { status: "PUBLISHED", approved: 2, pending: 0, submitted: 3, reviewers });
  assert.match(html, /Review open/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>\s*Close review and rank/);
  assert.match(html, /Waiting on 3 reviews from 2 readers/);
  const remaining = html.slice(html.indexOf("Readers with open reads"), html.indexOf("Finished readers"));
  assert.ok(remaining.indexOf("Charlie") < remaining.indexOf("Bravo"), "most outstanding first");
  assert.doesNotMatch(remaining, /Alpha/);
  assert.match(remaining, /Reassign 2 open reads/);
  assert.match(remaining, /Reassign 1 open read</);
  assert.ok(html.indexOf("Remaining work") < html.indexOf("Synthetic applications slot"));
  assert.ok(html.indexOf("Synthetic applications slot") < html.indexOf("Setup history"));
  assert.doesNotMatch(html, /Synthetic packet approval content|Release internal ranking to Board|Synthetic ranking slot/);
});

test("reassign is not offered when other readers have no room", async (t) => {
  const reviewers = ["Alpha", "Bravo", "Charlie", "Delta"].map((name, index) => ({ id: `r${index}`, name, capacity: 2, assigned: 2, submitted: index ? 2 : 0 }));
  const html = await markup(t, { status: "PUBLISHED", approved: 2, pending: 0, assigned: 8, submitted: 6, reviewers });
  assert.doesNotMatch(html, /Reassign 2 open reads/);
  assert.match(html, /Other readers have room for 0 more/);
});

test("a three-reader batch never offers a reassignment that cannot succeed", async (t) => {
  const reviewers = batch.reviewers.map((reader, index) => ({ ...reader, submitted: index ? 2 : 0 }));
  const holders = (code) => ({ code, assignments: [{ reviewerId: "r1", status: "ASSIGNED" }, { reviewerId: "r2", status: "SUBMITTED" }, { reviewerId: "r3", status: "SUBMITTED" }] });
  const visible = await markup(t, { status: "PUBLISHED", pending: 0, approved: 2, submitted: 4, reviewers, packetHolders: [holders("APP-001"), holders("APP-002")] });
  assert.doesNotMatch(visible, /Reassign 2 open reads/);
  assert.match(visible, /Every other reader with room already has APP-001 and 1 more/);
});

test("with packets hidden, a three-reader batch still withholds the impossible reassignment", async (t) => {
  const reviewers = batch.reviewers.map((reader, index) => ({ ...reader, submitted: index ? 2 : 0 }));
  const hidden = await markup(t, { status: "PUBLISHED", pending: 0, approved: 0, submitted: 4, packets: 0, reviewers, packetHolders: [] }, { packetsHidden: true });
  assert.match(hidden, /Every other reader already has these applications/);
});

test("a draft reader sees no approval counts, no late or reset nudge, and no ready-looking open button", async (t) => {
  const { screeningPacketsHidden, lateSubmissionCount } = await import("./screening-stage.ts");
  // What the page derives for an enrolled reader of a DRAFT batch: no packets, nothing assigned.
  const packetsHidden = screeningPacketsHidden({ viewerId: "r1", reviewers: batch.reviewers, packetCount: 0, assigned: 0 });
  const lateCount = lateSubmissionCount({ submittedCount: 5, packetCount: 0, packetsHidden });
  const html = await markup(t, { approved: 0, pending: 0, assigned: 0, packets: 0 }, { queue: [], packetsHidden, lateCount, submittedCount: 5 });
  assert.equal(packetsHidden, true);
  assert.match(html, /withheld from you because you are a reader/);
  assert.match(html, /Hidden while you are a reader in this batch/);
  assert.doesNotMatch(html, /0 approved|0 applications ×|submitted after this batch/);
  assert.match(html, /cannot show whether every copy is approved/);
  assert.doesNotMatch(html, /class="button-primary[^"]*"[^>]*>\s*Assign readers and open review/);
  assert.match(html, /class="button-secondary[^"]*"[^>]*>\s*Assign readers and open review/);
});

test("a closed cycle drops reset", async (t) => {
  const draft = await markup(t, {}, { cycleClosed: true, lateCount: 1 });
  assert.doesNotMatch(draft, />Start over</);
  assert.match(draft, /This cycle is closed/);
});

test("a closed cycle names only Board as the release audience", async (t) => {
  const preview = await markup(t, frozen, { cycleClosed: true });
  assert.match(preview, /<button type="button" class="button-primary[^"]*">Release internal ranking to Board<\/button>/);
  assert.match(preview, /Closed, not released\. You see the internal ranking because you are an Owner; Board see it only after an Owner releases it\. Applicant outcomes are unchanged\./);
  assert.doesNotMatch(preview, /Recruitment Committee/);
});

test("a closed cycle's released ranking names only Board", async (t) => {
  const released = await markup(t, { ...frozen, releasedAt: "2026-10-17T12:00:00Z" }, { cycleClosed: true, canRelease: false });
  assert.match(released, /Internal ranking released to Board on Oct 17, 2026/);
  assert.doesNotMatch(released, /Recruitment Committee|Releas(e internal ranking|ing) to/);
});

test("an open cycle's release control names Board and Recruitment Committee", async (t) => {
  const preview = await markup(t, frozen);
  assert.match(preview, /<button type="button" class="button-primary[^"]*">Release internal ranking to Board and Recruitment Committee<\/button>/);
  assert.equal(preview.match(/Release internal ranking to/g)?.length, 1, "one release control");
  assert.match(preview, /Closed, not released\. You see the internal ranking because you are an Owner; Board and Recruitment Committee see it only after an Owner releases it\. Applicant outcomes are unchanged\./);
});

test("non-Owners get no release control in open or closed cycles, only the audience they wait on", async (t) => {
  for (const [cycleClosed, audience] of [[false, "Board and Recruitment Committee"], [true, "Board"]]) {
    await t.test(cycleClosed ? "closed cycle" : "open cycle", async (st) => {
      const html = await markup(st, frozen, { canRelease: false, cycleClosed });
      assert.doesNotMatch(html, /<button[^>]*>[^<]*Releas/);
      assert.match(html, new RegExp(`Closed, not released\\. Only Owners see the internal ranking until one of them releases it to ${audience}\\. Applicant outcomes are unchanged\\.`));
      assert.doesNotMatch(html, /Synthetic ranking slot/);
    });
  }
});

test("release pending label and success notice name the same audience as the control", async (t) => {
  const { jsx: realJsx, jsxs: realJsxs, Fragment } = await import("react/jsx-runtime");
  for (const [cycleClosed, audience] of [[false, "Board and Recruitment Committee"], [true, "Board"]]) {
    for (const pending of [false, true]) {
      let release;
      const calls = [];
      const capture = (real) => (type, props, key) => {
        if (type === "button" && /Releas/.test(String(props.children))) release = props;
        return real(type, props, key);
      };
      const mocks = [
        t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } }),
        t.mock.module("react/jsx-runtime", { namedExports: { jsx: capture(realJsx), jsxs: capture(realJsxs), Fragment } }),
        t.mock.module("@/lib/use-action", { namedExports: { useAction: () => ({
          pending, error: "", success: pending ? "" : `Internal ranking is visible to ${audience}. Applicant outcomes are unchanged.`, setSuccess() {},
          run: async (...args) => { calls.push(args); return { ok: true }; },
        }) } }),
      ];
      const { default: Controls } = await import(`./screening-controls.tsx?release-${cycleClosed}-${pending}`);
      const html = renderToStaticMarkup(createElement(Controls, {
        cycleId: "cycle", members: [], submittedCount: 2, batch: { ...batch, ...frozen }, canRelease: true, cycleClosed, ranking: rankingSlot,
      }));
      for (const mock of mocks) mock.restore();
      if (pending) {
        assert.match(html, new RegExp(`<button type="button" disabled="" class="button-primary[^"]*">Releasing to ${audience}…</button>`));
        continue;
      }
      assert.match(html, new RegExp(`>Release internal ranking to ${audience}</button>`));
      assert.match(html, new RegExp(`Internal ranking is visible to ${audience}\\. Applicant outcomes are unchanged\\.`));
      if (cycleClosed) assert.doesNotMatch(html, /Recruitment Committee/);
      await release.onClick();
      assert.deepEqual(calls, [[
        { cycleId: "cycle", action: "RELEASE", batchId: "batch" },
        { successMessage: `Internal ranking is visible to ${audience}. Applicant outcomes are unchanged.` },
      ]]);
    }
  }
});

test("a copy that failed the identity check opens straight on the editor", async (t) => {
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  const { default: PacketAction } = await import("./packet-action.tsx");
  const responses = [{ question: "Why consulting?", answer: "Synthetic answer" }];
  const direct = renderToStaticMarkup(createElement(PacketAction, { cycleId: "cycle", packetId: "p", status: "PENDING", responses, editing: true }));
  assert.match(direct, /<textarea/);
  assert.doesNotMatch(direct, /<details|Edit redacted answers/);
  const tucked = renderToStaticMarkup(createElement(PacketAction, { cycleId: "cycle", packetId: "p", status: "PENDING", responses }));
  assert.match(tucked, /<details[^>]*>\s*<summary[^>]*>.*Edit redacted answers/s);
});

test("every review in enables close", async (t) => {
  const html = await markup(t, { status: "PUBLISHED", approved: 2, pending: 0, submitted: 6, reviewers: closedReaders });
  assert.match(html, /<button type="button" class="button-primary[^"]*">\s*Close review and rank/);
  assert.match(html, /Every reader has submitted/);
});

test("closed review puts the ranking directly under the status band, with history collapsed", async (t) => {
  const html = await markup(t, frozen);
  assert.match(html, /Review closed/);
  assert.match(html, /Ranking not released/);
  assert.match(html, /You see the internal ranking because you are an Owner/);
  assert.match(html, />Release internal ranking to Board and Recruitment Committee<\/button>/);
  assert.match(html, /Applicant outcomes are unchanged/);
  assert.doesNotMatch(html, /Close review and rank/);
  const band = html.indexOf("workspace-metrics");
  const ranking = html.indexOf("Synthetic ranking slot");
  assert.ok(band < ranking, "status band first");
  for (const later of ["Setup history", "Synthetic applications slot", ">Readers<"]) {
    assert.ok(ranking < html.indexOf(later), `${later} follows the ranking`);
  }
  assert.doesNotMatch(html, /<details[^>]*open/);
});

test("internal release stays owner-only and a non-owner never gets the ranking", async (t) => {
  const nonOwner = await markup(t, frozen, { canRelease: false });
  assert.doesNotMatch(nonOwner, /<button[^>]*>[^<]*Releas/);
  assert.doesNotMatch(nonOwner, /Synthetic ranking slot/);
  assert.match(nonOwner, /Only Owners see the internal ranking until one of them releases it/);
  assert.match(nonOwner, /Owners only/);
});

test("a released ranking shows its visibility without offering release again", async (t) => {
  const released = await markup(t, { ...frozen, releasedAt: "2026-10-17T12:00:00Z" }, { canRelease: false });
  assert.match(released, /Ranking released/);
  assert.match(released, /Internal ranking released to Board and Recruitment Committee on Oct 17, 2026/);
  assert.match(released, /Synthetic ranking slot/);
  assert.doesNotMatch(released, /<button[^>]*>[^<]*Releas/);
});

test("the compact ranking spells recommendations and keeps every score, rubric note and evidence reachable", async () => {
  const { default: Ranking } = await import("./screening-ranking.tsx");
  const { rankScreeningResults } = await import("./screening-result-groups.ts");
  const review = (reviewerName, score, recommendation, note) => ({
    code: "APP-001", applicationId: "a1", applicantName: "Synthetic applicant", classYear: "JUNIOR", major: "Economics", events: ["Mass meeting"],
    reviewerId: reviewerName, reviewerName, recommendation, score, evidence: `${reviewerName} evidence`, submittedAt: "2026-09-01T00:00:00Z",
    ratings: [{ key: "analysis", name: "Analysis", weight: 1, score: Math.round(score), note }],
  });
  const html = renderToStaticMarkup(createElement(Ranking, { applicants: rankScreeningResults([
    review("Reader one", 4, "ADVANCE", "Clear structure"),
    review("Reader two", 3, "ADVANCE", null),
    review("Reader three", 2, "HOLD", null),
  ]) }));
  assert.match(html, /2 Advance · 1 Hold/);
  assert.match(html, /3\.0/);
  assert.match(html, /<details/);
  assert.doesNotMatch(html, /<details[^>]*open/);
  // The row's disclosure cue and inward focus ring render at every width.
  assert.doesNotMatch(html, /<svg[^>]*class="[^"]*\bhidden\b/);
  assert.match(html, /<summary[^>]*-outline-offset-2/);
  assert.match(html, /Clear structure/);
  assert.match(html, /Reader three evidence/);
  assert.match(html, /Junior · Economics/);
  assert.match(renderToStaticMarkup(createElement(Ranking, { applicants: [] })), /nothing to rank/);
});
