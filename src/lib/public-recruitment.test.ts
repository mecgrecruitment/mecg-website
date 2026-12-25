import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import { promisify } from "node:util";
import { recruitmentAction } from "./public-recruitment";

const NOW = Date.parse("2026-09-02T16:00:00-04:00");

test("recruitment action sends visitors to an open application", () => {
  assert.deepEqual(
    recruitmentAction({
      status: "OPEN",
      opensAt: "2026-09-02T08:00:00-04:00",
      closesAt: "2026-09-10T23:59:00-04:00",
    }, { now: NOW }),
    { href: "/apply", label: "Apply Now" },
  );
});

test("recruitment action never advertises a future application as open", () => {
  assert.deepEqual(
    recruitmentAction({
      status: "OPEN",
      opensAt: "2026-09-03T08:00:00-04:00",
      closesAt: "2026-09-10T23:59:00-04:00",
    }, { now: NOW }),
    { href: "/join", label: "Join MECG" },
  );
});

test("recruitment action supports an on-page update path while applications are inactive", () => {
  assert.deepEqual(
    recruitmentAction(
      { status: "IN_PROCESS" },
      {
        now: NOW,
        inactiveHref: "#recruitment-updates",
        inactiveLabel: "Get recruitment updates",
      },
    ),
    { href: "#recruitment-updates", label: "Get recruitment updates" },
  );
});

test("public recruitment distinguishes an available empty cycle from missing data", async () => {
  const { parsePublicRecruitment } = await import("./public-recruitment");
  assert.deepEqual(parsePublicRecruitment({ cycle: null, events: [] }), { kind: "available", cycle: null, events: [] });
  assert.equal(parsePublicRecruitment(null).kind, "unavailable");
  assert.equal(parsePublicRecruitment({ cycle: null }).kind, "unavailable");
});
test("public recruitment validates dates and permits only public event fields", async () => {
  const { parsePublicRecruitment } = await import("./public-recruitment");
  const cycle = { name: "Fall", status: "OPEN", opensAt: null, closesAt: "2026-10-30T23:00:00Z" };
  const event = { id: "public-event", name: "Meet MECG", kind: "GENERAL", startsAt: "2026-10-20T18:00:00Z", endsAt: null, location: "Campus", visibility: "PUBLIC" };
  const result = parsePublicRecruitment({ cycle, events: [event] });
  assert.equal(result.kind, "available");
  assert.equal(result.events.length, 1);
  for (const candidate of [{ cycle, events: [{ ...event, startsAt: "unknown" }] }, { cycle, events: [{ ...event, visibility: "INTERNAL" }] }, { cycle: { ...cycle, opensAt: "unknown" }, events: [] }, { cycle: null, events: [event] }]) assert.equal(parsePublicRecruitment(candidate).kind, "unavailable");
});
test("failed public recruitment RPC preserves an explicit unavailable outcome", async (t) => {
  let rejectTransport = false;
  t.mock.module("@/lib/supabase/public", { namedExports: { createPublicClient: () => ({ rpc: async () => {
    if (rejectTransport) throw new Error("private provider detail");
    return { data: { cycle: { name: "Active cycle", status: "OPEN", opensAt: null, closesAt: null }, events: [] }, error: { message: "unavailable" } };
  } }) } });
  const scenario = "failure";
  const { fetchPublicRecruitment } = await import(`./public-recruitment.ts?case=${scenario}`);
  assert.equal((await fetchPublicRecruitment()).kind, "unavailable");
  rejectTransport = true;
  assert.equal((await fetchPublicRecruitment()).kind, "unavailable");
});

// React's cache only works inside a server render, which needs Node's
// react-server condition, so this runs a real one in a child process.
test("the banner and the page share one recruitment read per render", async () => {
  const script = `
    import { mock } from "node:test";
    import { createRequire } from "node:module";
    const require = createRequire(process.cwd() + "/package.json");
    const { createElement, Fragment } = require("react");
    const { renderToReadableStream } = require("next/dist/compiled/react-server-dom-turbopack/server.node");
    let reads = 0;
    mock.module("@/lib/supabase/public", { namedExports: { createPublicClient: () => ({ rpc: async () => { reads += 1; return { data: { cycle: null, events: [] }, error: null }; } }) } });
    const { fetchPublicRecruitment } = await import("@/lib/public-recruitment");
    const Reader = async () => (await fetchPublicRecruitment()).kind;
    const totals = [];
    for (let render = 0; render < 2; render += 1) {
      await new Response(renderToReadableStream(createElement(Fragment, null, createElement(Reader), createElement(Reader)), {})).text();
      totals.push(reads);
    }
    console.log(JSON.stringify(totals));
  `;
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--conditions=react-server", "--experimental-test-module-mocks", "--import", "./scripts/esm-loader.mjs", "--input-type=module", "--eval", script,
  ], { env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
  // One read per render, and the second render reads again.
  assert.deepEqual(JSON.parse(stdout), [1, 2]);
});
