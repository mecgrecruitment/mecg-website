// Runs the Python audit tests with the rest of `npm test`. Synthetic data only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the outreach audit gates hold", () => {
  const file = fileURLToPath(new URL("./test_synthetic_audit.py", import.meta.url));
  const run = spawnSync("python3", ["-B", file], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr || String(run.error));
});
