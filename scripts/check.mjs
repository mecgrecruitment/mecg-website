#!/usr/bin/env node
// The pre-push checks as one command, so a shared machine queues once instead of once per check.
// Cheapest first, stopping at the first failure. A step that already passed on exactly these
// files is skipped. Full output is kept in .cache/check/<step>.log.
//   npm run check             type check, lint, unit tests
//   npm run check -- --build  the same, then a production build (uses your current environment)
//   npm run check -- --force  ignore earlier passes
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const unknown = args.filter((arg) => !["--build", "--force"].includes(arg));
if (unknown.length) { console.error(`Unknown option: ${unknown.join(" ")}`); process.exit(2); }

const cache = resolve(".cache/check");
mkdirSync(cache, { recursive: true });
const git = (gitArgs, env = {}) => execFileSync("git", gitArgs, { encoding: "utf8", env: { ...process.env, ...env } }).trim();

// Tree hash of every tracked and untracked, unignored file, built in a scratch index.
function filesHash() {
  const index = resolve(cache, `index-${process.pid}`);
  try {
    const real = resolve(git(["rev-parse", "--git-path", "index"]));
    if (existsSync(real)) copyFileSync(real, index);
    git(["add", "-A"], { GIT_INDEX_FILE: index });
    return git(["write-tree"], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(index, { force: true });
  }
}
function key() {
  const installed = "node_modules/.package-lock.json";
  return createHash("sha256").update(filesHash()).update(process.version)
    .update(existsSync(installed) ? readFileSync(installed) : "").digest("hex");
}

const steps = [
  { name: "types", command: ["npx", "tsc", "--noEmit", "-p", "tsconfig.check.json"], remember: true },
  { name: "lint", command: ["npm", "run", "-s", "lint"], remember: true },
  { name: "unit", command: ["npm", "test"], remember: true },
  // Depends on environment variables too, so a pass is never reused.
  ...(args.includes("--build") ? [{ name: "build", command: ["npm", "run", "build"], remember: false }] : []),
];

const passedFile = resolve(cache, "passed.json");
const before = key();
let passed = {};
try { passed = JSON.parse(readFileSync(passedFile, "utf8")); } catch { /* first run */ }
if (passed.key !== before || args.includes("--force")) passed = { key: before, steps: [] };

for (const { name, command, remember } of steps) {
  if (remember && passed.steps.includes(name)) { console.log(`${name}: already passed on these files`); continue; }
  const log = resolve(cache, `${name}.log`);
  const out = openSync(log, "w");
  const started = Date.now();
  const { status } = spawnSync(command[0], command.slice(1), { stdio: ["ignore", out, out] });
  closeSync(out);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (status !== 0) {
    console.error(readFileSync(log, "utf8").split("\n").slice(-60).join("\n"));
    console.error(`${name}: FAILED (exit ${status}) in ${seconds}s. Full log: ${log}`);
    process.exit(status || 1);
  }
  console.log(`${name}: passed in ${seconds}s (${log})`);
  // Files edited while a step ran were not necessarily the files it checked.
  if (remember && key() === before) {
    passed.steps.push(name);
    writeFileSync(passedFile, JSON.stringify(passed));
  }
}
