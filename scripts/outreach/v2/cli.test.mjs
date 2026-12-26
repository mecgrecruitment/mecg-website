// Command-line guards of the outreach scripts. Nothing connects to a database.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "outreach cli "));
after(() => rmSync(temp, { recursive: true }));
const env = { PATH: process.env.PATH };
const run = (cwd, args) => spawnSync(process.execPath, args, { cwd, env, encoding: "utf8" });

test("the loaders run from a path that needs escaping", () => {
  for (const item of ["package.json", "scripts", "src/lib"])
    cpSync(join(repo, item), join(temp, item), { recursive: true });
  symlinkSync(join(repo, "node_modules"), join(temp, "node_modules"));
  for (const file of ["hand-batch.ts", "people-batch.ts", "link/bridge.ts"]) {
    const result = run(temp, ["--import", "./scripts/esm-loader.mjs", "scripts/outreach/v2/" + file]);
    assert.notEqual(result.status, 0, file);
    assert.match(result.stderr, /Pass /, file);
  }
});

test("triage refuses to write into the folder it runs from", () => {
  const triage = join(repo, "scripts/outreach/v2/triage.ts");
  const result = run(temp, [
    "--import",
    join(repo, "scripts/esm-loader.mjs"),
    triage,
    "missing.json",
    ".",
    "2026-12-21",
  ]);
  assert.match(result.stderr, /Keep exports outside the website/);
});

test("binding the provider checks the configured follow-up day", async () => {
  const source = (name) => new URL("../../../src/lib/outreach/" + name, import.meta.url).href;
  const real = await import(source("database.ts"));
  const cfg = { frozen: true, sender: { monitored: true }, wave: "2026-12-22", followUpDay: "2027-01-06" };
  mock.module(source("database.ts"), {
    namedExports: { ...real, digest: () => "bound", getSettings: async () => cfg },
  });
  let checked;
  mock.module(source("sequence.ts"), {
    namedExports: {
      ...(await import(source("sequence.ts"))),
      checkContract: (...args) => {
        checked = args.slice(4);
        throw Error("stop here");
      },
    },
  });
  const { bind } = await import("./provision.ts");
  const ctx = { db: async () => [], env: { test: true, binding: "bound" } };
  const binding = {
    manifest: { test: true },
    contract: { verifiedSequenceUpdatedAt: "2026-12-20T00:00:00Z", zones: ["America/Detroit"] },
  };
  await assert.rejects(bind(ctx, binding), /stop here/);
  assert.deepEqual(checked, ["2026-12-22", "2027-01-06"]);
});
