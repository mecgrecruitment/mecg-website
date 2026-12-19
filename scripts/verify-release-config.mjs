import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import nextEnv from "@next/env";

import { releaseConfigurationIssues, stagingClerkConfigurationIssues } from "./release-config.mjs";

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, "..");
  nextEnv.loadEnvConfig(root, false, { info() {}, error() {} });
  const stagingClerk = process.argv.includes("--staging-clerk");
  const issues = stagingClerk
    ? stagingClerkConfigurationIssues(process.env)
    : releaseConfigurationIssues(process.env, { production: !process.argv.includes("--preview") });
  if (!stagingClerk && !existsSync(resolve(root, "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"))) issues.push("PDF.js runtime worker: missing; run npm ci");
  if (issues.length) {
    console.error("Release configuration is incomplete (values are never printed):\n" + issues.map(issue => `- ${issue}`).join("\n"));
    process.exitCode = 1;
  } else console.log("Release configuration checks passed. Provider connectivity, hosted migrations and authenticated journeys still require verification.");
}
