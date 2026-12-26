import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const hasParser = spawnSync("python3", ["-c", "import pglast"]).status === 0;

test("check:sql reads function names passed through screeningRpc", { skip: !hasParser && "pglast is not installed" }, () => {
  const root = mkdtempSync(path.join(tmpdir(), "check-sql-"));
  try {
    for (const dir of ["scripts", "supabase/migrations", "src/lib/supabase"]) mkdirSync(path.join(root, dir), { recursive: true });
    copyFileSync(new URL("./check-sql.py", import.meta.url), path.join(root, "scripts/check-sql.py"));
    writeFileSync(path.join(root, "supabase/migrations/20260101000000_a.sql"),
      "create function rush.real_v2() returns int language sql as $$ select 1 $$;\n");
    writeFileSync(path.join(root, "src/lib/supabase/database.types.ts"), "export type Database = {};\n");
    writeFileSync(path.join(root, "src/calls.ts"), [
      'screeningRpc(createAdminClient(), "real_v2", {});',
      'screeningRpc<Array<{ id: string }>>(await createClient(), "missing_v2");',
    ].join("\n"));
    const result = spawnSync("python3", [path.join(root, "scripts/check-sql.py")], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /rpc\("missing_v2"\) is called but no migration defines/);
    assert.doesNotMatch(result.stderr, /real_v2/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
