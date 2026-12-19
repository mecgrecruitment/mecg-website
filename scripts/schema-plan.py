#!/usr/bin/env python3
"""Plan a local-only migration from supabase/schemas with the pinned Supabase CLI."""

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path

from pglast import split

ROOT = Path(__file__).resolve().parent.parent
SUPABASE = ROOT / "supabase"

# pg-delta 2.116.0 flattens these left-associated ANDs while planning.
# Allow a drop/add pair only when the independent pg_dump snapshot still
# contains the original constraint and the proposed definition is equivalent.
CHECK_REWRITES = (
    ("board_decisions", "title", 200, "title = btrim(title)"),
    ("budget_requests", "title", 200, r"title !~ '^\s|\s$'::text"),
    ("officer_handoff_items", "label", 200, "label = btrim(label)"),
    ("officer_handoffs", "role_title", 80, "role_title = btrim(role_title)"),
    ("placements", "employer", 120, r"employer !~ '^\s|\s$'::text"),
)
CHECK_BODIES_SETUP = "SET local check_function_bodies = off"


def remove_equivalent_rechecks(sql, snapshot):
    statements = list(split(sql))
    for table, column, limit, predicate in CHECK_REWRITES:
        constraint = f"{table}_{column}_check"
        length_range = f"(char_length({column}) >= 1) AND (char_length({column}) <= {limit})"
        original = f"CONSTRAINT {constraint} CHECK ((({length_range}) AND ({predicate})))"
        reference = (snapshot / f"{table}.sql").read_text().splitlines()
        if not any(line.strip().removesuffix(",") == original for line in reference):
            continue
        drop = f'ALTER TABLE "rush"."{table}"\n  DROP CONSTRAINT "{constraint}"'
        add = f'ALTER TABLE "rush"."{table}"\n  ADD CONSTRAINT "{constraint}" CHECK (({length_range} AND ({predicate})))'
        if statements.count(drop) == 1 and statements.count(add) == 1:
            statements.remove(drop)
            statements.remove(add)
    if not statements or statements == [CHECK_BODIES_SETUP]:
        return ""
    return ";\n\n".join(statements) + ";\n"


def plan(name):
    scratch = SUPABASE / ".temp"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="schema-plan-", dir=scratch) as workspace:
        project = Path(workspace) / "supabase"
        project.mkdir()
        config = (SUPABASE / "config.toml").read_text()
        config = re.sub(r'^project_id\s*=.*$', f'project_id = "{Path(workspace).name}"', config, count=1, flags=re.M)
        config = re.sub(r'(\[auth\.third_party\.clerk\]\s+enabled\s*=\s*)true', r'\g<1>false', config, count=1)
        (project / "config.toml").write_text(config)
        for directory in ("schemas", "migrations"):
            shutil.copytree(SUPABASE / directory, project / directory)

        migrations = project / "migrations"
        before = {path.name for path in migrations.glob("*.sql")}
        result = subprocess.run(
            ["supabase", "db", "schema", "declarative", "sync", "--experimental", "--strict-coverage",
             "--schema", "rush", "--no-apply", "--file", name, "--workdir", workspace],
            cwd=workspace, capture_output=True, text=True,
        )
        if result.returncode:
            raise RuntimeError(result.stdout + result.stderr)
        created = sorted(path for path in migrations.glob("*.sql") if path.name not in before)
        if not created:
            return None, ""
        if len(created) != 1 or not re.fullmatch(rf"\d{{14}}_{re.escape(name)}\.sql", created[0].name):
            raise RuntimeError("Expected a single versioned SQL migration.")
        candidate = created[0]
        sql = remove_equivalent_rechecks(candidate.read_text(), SUPABASE / "schema/rush/tables")
        return candidate.name, sql


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", nargs="?", help="versioned migration name, using lowercase letters, digits and underscores")
    args = parser.parse_args()
    if args.name and not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", args.name):
        parser.error("Use a lowercase migration name of up to 64 characters.")
    filename, sql = plan(args.name or "check_declarative_drift")
    if not sql:
        print("The declared rush schema matches migration history.")
        return 0
    if not args.name:
        print("The declared rush schema differs from migration history.", file=sys.stderr)
        print(sql, file=sys.stderr)
        return 1
    migrations = SUPABASE / "migrations"
    versions = [path.name[:14] for path in migrations.glob("*.sql") if re.match(r"^\d{14}_", path.name)]
    if versions and filename[:14] <= max(versions):
        next_version = datetime.strptime(max(versions), "%Y%m%d%H%M%S") + timedelta(seconds=1)
        filename = next_version.strftime("%Y%m%d%H%M%S") + filename[14:]
    with (migrations / filename).open("x") as migration:
        migration.write(sql)
    print(f"Created supabase/migrations/{filename}. Review the SQL before applying it.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError) as error:
        print(error, file=sys.stderr)
        sys.exit(1)
