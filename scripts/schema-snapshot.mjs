#!/usr/bin/env node
// Regenerates supabase/schema/: a readable, one-file-per-object view of the
// CURRENT `rush` schema, taken from the local Supabase database after a full
// `supabase db reset`.
//
//   npm run schema:snapshot
//   npm run schema:snapshot -- --check  # compare without rewriting files
//
// The migrations stay the deploy mechanism. This directory is generated, never
// hand-edited, and CI fails when it differs from what the migrations produce.
// It is a reading aid and a drift guard, not a script you can apply: objects
// are split by family, not ordered by dependency.
//
// Source: pg_dump --schema-only inside the local database container, split on
// pg_dump's own object headers. Output is normalised (no owners, no dump
// version, no per-dump random tokens) and sorted, so two runs against the same
// migrations are byte-identical.
//
// Container: supabase_db_<project_id>, with project_id read from
// supabase/config.toml. Override with SCHEMA_SNAPSHOT_CONTAINER.

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "supabase", "schema", "rush");
const SCHEMA = "rush";

export function containerName() {
  if (process.env.SCHEMA_SNAPSHOT_CONTAINER) return process.env.SCHEMA_SNAPSHOT_CONTAINER;
  const config = readFileSync(join(ROOT, "supabase", "config.toml"), "utf8");
  const match = config.match(/^project_id\s*=\s*"([^"]+)"/m);
  if (!match) throw new Error("project_id not found in supabase/config.toml");
  return `supabase_db_${match[1]}`;
}

function dumpSchema(container) {
  try {
    return execFileSync(
      "docker",
      ["exec", container, "pg_dump", "-U", "postgres", "--schema-only", `--schema=${SCHEMA}`, "--no-owner", "--no-comments"],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    throw new Error(
      `Could not run pg_dump in container ${container}. Start the local database and run ` +
        `\`supabase db reset --local --no-seed\` first.\n${error.stderr ?? error.message}`,
    );
  }
}

// pg_dump marks every object with "--\n-- Name: X; Type: T; Schema: S; Owner: -\n--".
export function parseBlocks(dump) {
  const lines = dump.split("\n");
  const blocks = [];
  let current = null;
  for (let i = 0; i < lines.length; i++) {
    const header = lines[i + 1]?.match(/^-- Name: (.+?); Type: (.+?); Schema: [^;]+; Owner: .*$/);
    if (lines[i] === "--" && header && lines[i + 2] === "--") {
      current = { name: header[1], type: header[2], body: [] };
      blocks.push(current);
      i += 2;
      continue;
    }
    if (lines[i].startsWith("-- PostgreSQL database dump complete")) current = null;
    if (current) current.body.push(lines[i]);
  }
  for (const block of blocks) {
    block.sql = block.body
      .filter((line) => !/^SET default_(tablespace|table_access_method)\b/.test(line))
      .filter((line) => !/^\\(un)?restrict\b/.test(line))
      .map((line) => line.replace(/\s+$/, ""))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .replace(/\n--$/, ""); // the divider that precedes pg_dump's closing banner
    delete block.body;
  }
  return blocks.filter((block) => block.sql);
}

const ident = String.raw`"?([A-Za-z_][A-Za-z0-9_]*)"?`;
const onTable = new RegExp(String.raw`\bON (?:ONLY )?${SCHEMA}\.${ident}`);
const alterTable = new RegExp(String.raw`ALTER TABLE (?:ONLY )?${SCHEMA}\.${ident}`);
const ownedBy = new RegExp(String.raw`OWNED BY ${SCHEMA}\.${ident}\.`);

const RANK = {
  TYPE: 0, TABLE: 0, VIEW: 0, "MATERIALIZED VIEW": 0, FUNCTION: 0, SEQUENCE: 1, CONSTRAINT: 2, "CHECK CONSTRAINT": 3,
  "FK CONSTRAINT": 4, INDEX: 5, "ROW SECURITY": 6, POLICY: 7, TRIGGER: 8, ACL: 9,
};

// Decide which file a block belongs to: [family, name]. Family "misc" collects
// schema-wide items (schema ACL, default privileges, orphan sequences).
export function place(block) {
  const { type, name, sql } = block;
  switch (type) {
    case "TABLE": return ["tables", name];
    case "VIEW": case "MATERIALIZED VIEW": return ["views", name];
    case "TYPE": case "DOMAIN": return ["types", name];
    case "FUNCTION": case "PROCEDURE": return ["functions", name.split("(")[0]];
    case "SEQUENCE": {
      const owner = sql.match(ownedBy) ?? sql.match(alterTable); // identity sequences use ALTER TABLE
      return owner ? ["tables", owner[1]] : ["misc", "sequences"];
    }
    case "CONSTRAINT": case "CHECK CONSTRAINT": case "FK CONSTRAINT": case "ROW SECURITY": {
      const table = sql.match(alterTable);
      return table ? ["tables", table[1]] : ["misc", "other"];
    }
    case "INDEX": case "POLICY": case "TRIGGER": {
      const table = sql.match(onTable);
      return table ? ["tables", table[1]] : ["misc", "other"];
    }
    case "ACL": {
      const target = name.match(/^(TABLE|COLUMN|SEQUENCE|FUNCTION|PROCEDURE|TYPE|DOMAIN|VIEW) (.+)$/);
      if (!target) return ["misc", "grants"];
      const [, kind, rest] = target;
      if (kind === "TABLE") return ["tables", rest];
      if (kind === "COLUMN") return ["tables", rest.split(".")[0]];
      if (kind === "FUNCTION" || kind === "PROCEDURE") return ["functions", rest.split("(")[0]];
      if (kind === "TYPE" || kind === "DOMAIN") return ["types", rest];
      if (kind === "VIEW") return ["views", rest];
      return ["misc", "grants"]; // SEQUENCE ACL: resolved below
    }
    default: return ["misc", "grants"];
  }
}

function render(label, blocks) {
  const sorted = [...blocks].sort(
    (a, b) => (RANK[a.type] ?? 99) - (RANK[b.type] ?? 99) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  const parts = [
    `-- GENERATED by scripts/schema-snapshot.mjs from the local database after a full reset.`,
    `-- Do not edit. To change this object, add a migration, reset, run \`npm run schema:snapshot\`.`,
    `-- ${label}`,
  ];
  for (const block of sorted) parts.push(`\n-- ${block.type}: ${block.name}\n${block.sql}`);
  return `${parts.join("\n").trimEnd()}\n`;
}

function safeFile(name) {
  return name.replace(/[^A-Za-z0-9_.-]/g, "_");
}

export function buildFiles(dump) {
  const blocks = parseBlocks(dump).filter((block) => block.type !== "SCHEMA");
  const views = new Set(blocks.filter((block) => block.type === "VIEW" || block.type === "MATERIALIZED VIEW").map((block) => block.name));
  // Sequence ACLs follow their sequence's table.
  const seqTable = new Map();
  for (const block of blocks) {
    if (block.type !== "SEQUENCE") continue;
    const [family, table] = place(block);
    if (family === "tables") seqTable.set(block.name, table);
  }
  const groups = new Map();
  for (const block of blocks) {
    let [family, name] = place(block);
    // pg_dump labels a view's grants as TABLE or COLUMN ACLs.
    if (family === "tables" && views.has(name)) family = "views";
    if (block.type === "ACL" && block.name.startsWith("SEQUENCE ")) {
      const table = seqTable.get(block.name.slice("SEQUENCE ".length));
      if (table) [family, name] = ["tables", table];
    }
    const path = `${family}/${safeFile(name)}.sql`;
    if (!groups.has(path)) groups.set(path, { label: `${family.replace(/s$/, "")} ${name}`, blocks: [] });
    groups.get(path).blocks.push(block);
  }
  const files = new Map();
  for (const [path, group] of groups) files.set(path, render(group.label, group.blocks));
  return files;
}

export function snapshotDifferences(expected, actual) {
  const paths = [...new Set([...expected.keys(), ...actual.keys()])].sort();
  return paths.flatMap((path) => {
    if (!expected.has(path)) return [`Added in database: ${path}`];
    if (!actual.has(path)) return [`Missing in database: ${path}`];
    if (expected.get(path) !== actual.get(path)) return [`Changed in database: ${path}`];
    return [];
  });
}

function readSnapshot() {
  return new Map(readdirSync(OUT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [relative(OUT, path).split(sep).join("/"), readFileSync(path, "utf8")];
    }));
}

function main() {
  const container = containerName();
  const files = buildFiles(dumpSchema(container));
  if (process.argv.includes("--check")) {
    const differences = snapshotDifferences(readSnapshot(), files);
    if (differences.length) {
      console.error(differences.join("\n"));
      console.error("The database schema differs from the checked-in clean-reset snapshot.");
      process.exitCode = 1;
    } else {
      console.log(`All ${files.size} schema files from ${container} match the checked-in clean-reset snapshot.`);
    }
    return;
  }
  rmSync(OUT, { recursive: true, force: true });
  for (const [path, content] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const target = join(OUT, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const byFamily = {};
  for (const path of files.keys()) byFamily[path.split("/")[0]] = (byFamily[path.split("/")[0]] ?? 0) + 1;
  console.log(`Wrote ${files.size} files to supabase/schema/rush from ${container}:`, byFamily);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
