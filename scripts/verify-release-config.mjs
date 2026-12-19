import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import nextEnv from "@next/env";

import { releaseConfigurationIssues, stagingClerkConfigurationIssues, stagingDeploymentConfigurationIssues } from "./release-config.mjs";

function main() {
  const { values } = parseArgs({
    options: { preview: { type: "boolean" }, staging: { type: "boolean" }, "staging-clerk": { type: "boolean" } },
  });
  if (Object.values(values).filter(Boolean).length > 1) {
    throw new Error("Choose one release configuration mode: --preview, --staging, or --staging-clerk.");
  }
  const root = resolve(import.meta.dirname, "..");
  nextEnv.loadEnvConfig(root, false, { info() {}, error() {} });
  const check = values["staging-clerk"] ? stagingClerkConfigurationIssues
    : values.staging ? stagingDeploymentConfigurationIssues : releaseConfigurationIssues;
  const issues = check(process.env, { production: !values.preview });
  if (!values["staging-clerk"] && !existsSync(resolve(root, "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"))) {
    issues.push("PDF.js runtime worker: missing; run npm ci");
  }
  if (issues.length) {
    console.error("Release configuration is incomplete (values are never printed):\n" + issues.map(issue => `- ${issue}`).join("\n"));
    process.exitCode = 1;
  } else console.log("Release configuration checks passed. Provider connectivity, hosted migrations and authenticated journeys still require verification.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
      ? "Unknown release configuration option. Use --preview, --staging, or --staging-clerk."
      : error.message);
    process.exitCode = 1;
  }
}
