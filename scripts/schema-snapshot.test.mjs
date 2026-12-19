import assert from "node:assert/strict";
import test from "node:test";

import { buildFiles, snapshotDifferences } from "./schema-snapshot.mjs";

const dump = `
--
-- Name: t; Type: TABLE; Schema: rush; Owner: -
--

CREATE TABLE rush.t (
    id bigint NOT NULL${"   "}
);


--
-- Name: f(integer); Type: FUNCTION; Schema: rush; Owner: -
--

CREATE FUNCTION rush.f(a integer) RETURNS integer LANGUAGE sql AS $$ select a $$;


--
-- Name: f(text); Type: FUNCTION; Schema: rush; Owner: -
--

CREATE FUNCTION rush.f(a text) RETURNS text LANGUAGE sql AS $$ select a $$;


--
-- Name: t t_pkey; Type: CONSTRAINT; Schema: rush; Owner: -
--

ALTER TABLE ONLY rush.t
    ADD CONSTRAINT t_pkey PRIMARY KEY (id);


--
-- Name: t_idx; Type: INDEX; Schema: rush; Owner: -
--

CREATE INDEX t_idx ON rush.t USING btree (id);


--
-- Name: FUNCTION f(a integer); Type: ACL; Schema: rush; Owner: -
--

GRANT ALL ON FUNCTION rush.f(a integer) TO authenticated;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: rush; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA rush GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--
`;

test("splits a dump into one file per table and function, overloads together", () => {
  const files = buildFiles(dump);
  assert.deepEqual([...files.keys()].sort(), ["functions/f.sql", "misc/grants.sql", "tables/t.sql"]);
  const fn = files.get("functions/f.sql");
  assert.match(fn, /rush\.f\(a integer\)/);
  assert.match(fn, /rush\.f\(a text\)/);
  assert.ok(fn.indexOf("CREATE FUNCTION") < fn.indexOf("GRANT ALL"), "grants follow definitions");
  const table = files.get("tables/t.sql");
  assert.ok(table.indexOf("CREATE TABLE") < table.indexOf("PRIMARY KEY") && table.indexOf("PRIMARY KEY") < table.indexOf("CREATE INDEX"));
  assert.doesNotMatch(table, / +\n/, "trailing whitespace is stripped");
});

test("output is independent of dump order", () => {
  const blocks = dump.split(/\n(?=--\n-- Name:)/);
  const shuffled = [blocks[0], ...blocks.slice(1, -1).reverse(), blocks.at(-1)].join("\n");
  const sorted = (text) => [...buildFiles(text)].sort(([a], [b]) => (a < b ? -1 : 1));
  assert.deepEqual(sorted(shuffled), sorted(dump));
});

test("view grants are rendered with their definition and one final newline", () => {
  const files = buildFiles(`
--
-- Name: visible_t; Type: VIEW; Schema: rush; Owner: -
--

CREATE VIEW rush.visible_t AS SELECT id FROM rush.t;

--
-- Name: TABLE visible_t; Type: ACL; Schema: rush; Owner: -
--

GRANT SELECT ON TABLE rush.visible_t TO service_role;
--
`);
  assert.deepEqual([...files.keys()], ["views/visible_t.sql"]);
  assert.match(files.get("views/visible_t.sql"), /CREATE VIEW[\s\S]+GRANT SELECT ON TABLE rush.visible_t TO service_role;\n$/);
});


test("checks the complete snapshot without overlooking changed, missing, or extra objects", () => {
  const original = buildFiles(dump);
  assert.deepEqual(snapshotDifferences(original, new Map([...original].reverse())), []);
  const altered = new Map(original);
  altered.set("tables/t.sql", altered.get("tables/t.sql").replace("bigint", "integer"));
  altered.delete("misc/grants.sql");
  altered.set("tables/u.sql", "CREATE TABLE rush.u ();");
  assert.deepEqual(snapshotDifferences(original, altered), [
    "Missing in database: misc/grants.sql",
    "Changed in database: tables/t.sql",
    "Added in database: tables/u.sql",
  ]);
});
