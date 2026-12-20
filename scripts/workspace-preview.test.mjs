import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);

for (const [linked, message] of [
  ["src", /Cannot preview linked source: src/],
  ["src/lib/auth.ts", /Cannot preview linked source: src\/lib\/auth\.ts/],
  [".audit/workspace-preview-app", /Preview directory must be an isolated directory/],
]) {
  test("workspace preview stops before touching a linked " + linked, async (t) => {
    const root = await mkdtemp(join(tmpdir(), "mecg-preview-test-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const script = join(root, "scripts/preview-workspaces.mjs");
    await mkdir(join(root, "scripts"));
    await copyFile(new URL("./preview-workspaces.mjs", import.meta.url), script);
    await mkdir(join(root, ".audit"));
    await mkdir(join(root, "original/lib"), { recursive: true });
    const original = join(root, "original/lib/auth.ts");
    await writeFile(original, "untouched");
    if (linked === "src/lib/auth.ts") {
      await mkdir(join(root, "src/lib"), { recursive: true });
      await symlink(original, join(root, linked), "file");
    } else {
      await symlink(join(root, "original"), join(root, linked), "dir");
    }
    await assert.rejects(run(process.execPath, [script], { cwd: root, timeout: 5_000 }), (error) => {
      assert.match(error.stderr, message);
      return true;
    });
    assert.equal(await readFile(original, "utf8"), "untouched");
  });
}

test("synthetic report and review scenarios stay separate and opt in explicitly", async (t) => {
  const previous = process.env.PREVIEW_SCENARIO;
  t.after(() => {
    if (previous === undefined) delete process.env.PREVIEW_SCENARIO;
    else process.env.PREVIEW_SCENARIO = previous;
  });
  for (const scenario of ["default", "review-evidence", "cycle-report"]) {
    process.env.PREVIEW_SCENARIO = scenario;
    const { cycle, fixtureResponse } = await import("./workspace-preview/fixtures.mjs?scenario=" + scenario);
    function response(url, method) {
      let result;
      fixtureResponse({ url, method, headers: {} }, { setHeader() {}, end(json) { result = JSON.parse(json); } });
      return result;
    }
    const report = response("/rest/v1/rpc/recruitment_analytics", "POST");
    const [applicant] = response("/rest/v1/applications?id=eq.preview-app-4", "GET");
    assert.equal(applicant.evaluation_assignments.length, scenario === "review-evidence" ? 4 : 0);
    assert.equal(report.available, scenario === "cycle-report");
    assert.equal(cycle.status === "CLOSED", scenario === "cycle-report");
    if (scenario === "cycle-report") {
      assert.equal(report.criteria.find(row => row.suppressed).average, null);
      assert.equal(report.rounds.find(row => !row.assigned).completionRate, null);
      assert.equal(report.workload.buckets.reduce((total, bucket) => total + bucket.evaluatorCount, 0), report.workload.evaluatorCount);
    }
  }
});

test("a clean checkout adds preview controls to the copied app layout only", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "mecg-preview-clean-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const layout = await readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  for (const name of ["src/app", "src/components", "src/lib", "scripts", "public", "node_modules/next/dist/bin"]) {
    await mkdir(join(root, name), { recursive: true });
  }
  const script = join(root, "scripts/preview-workspaces.mjs");
  await copyFile(new URL("./preview-workspaces.mjs", import.meta.url), script);
  await cp(new URL("./workspace-preview/", import.meta.url), join(root, "scripts/workspace-preview"), { recursive: true });
  for (const name of ["src/lib/auth.ts", "src/proxy.ts", "postcss.config.mjs", "node_modules/next/dist/bin/next"]) {
    await writeFile(join(root, name), "// Stub for isolated preview setup");
  }
  await writeFile(join(root, "src/app/layout.tsx"), layout);
  await writeFile(join(root, "package.json"), "{}");
  await writeFile(join(root, "tsconfig.json"), "{}");

  // The stub exits immediately. No Next server or real provider is needed.
  await run(process.execPath, [script], { cwd: root, timeout: 10_000 });
  const copy = await readFile(join(root, ".audit/workspace-preview-app/src/app/layout.tsx"), "utf8");
  assert.match(copy, /<PreviewNavigation \/>\s*\{children\}/);
  assert.equal((copy.match(/<PreviewNavigation \/>/g) ?? []).length, 1);
  assert.equal(await readFile(join(root, "src/app/layout.tsx"), "utf8"), layout);
  assert.equal(await readFile(join(root, "src/lib/auth.ts"), "utf8"), "// Stub for isolated preview setup");
});
