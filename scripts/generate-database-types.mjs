import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = join(root, "src/lib/supabase/database.generated.ts");
const check = process.argv[2] === "--check";
const output = execFileSync("supabase", ["gen", "types", "typescript", "--local", "--schema", "rush"], {
  cwd: root,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});
const content = `${output.trimEnd()}\n`;
if (!content.startsWith("export type Json =") || !content.includes("export type Database = {\n  rush: {")) {
  throw new Error("Supabase did not return the rush TypeScript schema.");
}

if (check) {
  if (content !== readFileSync(target, "utf8")) {
    console.error("Database types differ from the local schema. Reset locally and run npm run supabase:types.");
    process.exitCode = 1;
  } else {
    console.log("Generated TypeScript types match the local rush schema.");
  }
} else {
  const temp = mkdtempSync(join(dirname(target), ".database-types-"));
  try {
    const generated = join(temp, "database.generated.ts");
    writeFileSync(generated, content);
    renameSync(generated, target);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
