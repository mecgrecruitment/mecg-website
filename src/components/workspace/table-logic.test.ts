import assert from "node:assert/strict";
import test from "node:test";
import {
  ariaSortFor,
  compareWithBlanksLast,
  formatSortParam,
  isTextEntryTarget,
  nextSort,
  pageSelectionState,
  parseSortParam,
  rowKeyReducer,
  toggleId,
  togglePage,
} from "./table-logic.ts";

const KEYS = ["name", "stage", "submitted"];
const FALLBACK = { key: "name", dir: "asc" } as const;

test("sort params parse to key and direction and fall back on anything unknown", () => {
  assert.deepEqual(parseSortParam("stage", KEYS, FALLBACK), { key: "stage", dir: "asc" });
  assert.deepEqual(parseSortParam("-submitted", KEYS, FALLBACK), { key: "submitted", dir: "desc" });
  assert.deepEqual(parseSortParam("-bogus", KEYS, FALLBACK), FALLBACK);
  assert.deepEqual(parseSortParam("", KEYS, FALLBACK), FALLBACK);
  assert.deepEqual(parseSortParam(null, KEYS, FALLBACK), FALLBACK);
});

test("sort params round-trip and the default leaves the URL clean", () => {
  for (const sort of [{ key: "stage", dir: "asc" }, { key: "submitted", dir: "desc" }] as const) {
    assert.deepEqual(parseSortParam(formatSortParam(sort, FALLBACK), KEYS, FALLBACK), sort);
  }
  assert.equal(formatSortParam(FALLBACK, FALLBACK), null);
  assert.equal(formatSortParam({ key: "name", dir: "desc" }, FALLBACK), "-name");
});

test("a header click starts a new column in its first direction and flips the active one", () => {
  assert.deepEqual(nextSort({ key: "name", dir: "asc" }, "submitted", "desc"), { key: "submitted", dir: "desc" });
  assert.deepEqual(nextSort({ key: "submitted", dir: "desc" }, "submitted", "desc"), { key: "submitted", dir: "asc" });
  assert.deepEqual(nextSort({ key: "name", dir: "asc" }, "name"), { key: "name", dir: "desc" });
});

test("aria-sort reflects only the active column", () => {
  const sort = { key: "stage", dir: "desc" } as const;
  assert.equal(ariaSortFor(sort, "stage"), "descending");
  assert.equal(ariaSortFor({ key: "stage", dir: "asc" }, "stage"), "ascending");
  assert.equal(ariaSortFor(sort, "name"), "none");
  assert.equal(ariaSortFor(undefined, "name"), "none");
});

test("blank values sort last whichever way the column runs", () => {
  const values = [3, null, 1, undefined, 2];
  assert.deepEqual([...values].sort((a, b) => compareWithBlanksLast(a, b, "asc")), [1, 2, 3, null, undefined]);
  assert.deepEqual([...values].sort((a, b) => compareWithBlanksLast(a, b, "desc")), [3, 2, 1, null, undefined]);
  assert.deepEqual(["b", "", "a"].sort((a, b) => compareWithBlanksLast(a, b, "asc")), ["a", "b", ""]);
});

test("selection toggles without mutating the previous set", () => {
  const before = new Set(["a"]);
  const added = toggleId(before, "b");
  assert.deepEqual([...added].sort(), ["a", "b"]);
  assert.deepEqual([...before], ["a"]);
  assert.deepEqual([...toggleId(added, "a")], ["b"]);
});

test("the header checkbox selects every selectable row, then clears them, and leaves other pages alone", () => {
  const ids = ["a", "b", "c"];
  assert.equal(pageSelectionState(new Set(), ids), "none");
  assert.equal(pageSelectionState(new Set(["a"]), ids), "some");
  assert.equal(pageSelectionState(new Set(ids), ids), "all");
  assert.equal(pageSelectionState(new Set(), []), "none");
  assert.deepEqual([...togglePage(new Set(["x", "a"]), ids)].sort(), ["a", "b", "c", "x"]);
  assert.deepEqual([...togglePage(new Set(["x", ...ids]), ids)], ["x"]);
});

test("row keys: J/K and arrows move and clamp at the ends", () => {
  assert.deepEqual(rowKeyReducer("j", 0, 3), { type: "focus", index: 1 });
  assert.deepEqual(rowKeyReducer("ArrowDown", 2, 3), { type: "focus", index: 2 });
  assert.deepEqual(rowKeyReducer("k", 1, 3), { type: "focus", index: 0 });
  assert.deepEqual(rowKeyReducer("ArrowUp", 0, 3), { type: "focus", index: 0 });
  assert.deepEqual(rowKeyReducer("Home", 2, 3), { type: "focus", index: 0 });
  assert.deepEqual(rowKeyReducer("End", 0, 3), { type: "focus", index: 2 });
});

test("row keys: with no row focused the first move lands on row 0", () => {
  assert.deepEqual(rowKeyReducer("j", -1, 5), { type: "focus", index: 0 });
  assert.deepEqual(rowKeyReducer("k", -1, 5), { type: "focus", index: 0 });
});

test("row keys: Enter opens, X and Space toggle, but only on a focused row", () => {
  assert.deepEqual(rowKeyReducer("Enter", 1, 3), { type: "open", index: 1 });
  assert.deepEqual(rowKeyReducer("x", 1, 3), { type: "toggle", index: 1 });
  assert.deepEqual(rowKeyReducer(" ", 2, 3), { type: "toggle", index: 2 });
  assert.equal(rowKeyReducer("Enter", -1, 3), null);
  assert.equal(rowKeyReducer("x", -1, 3), null);
});

test("row keys ignore an empty table, modifier chords and unrelated keys", () => {
  assert.equal(rowKeyReducer("j", 0, 0), null);
  assert.equal(rowKeyReducer("k", 1, 3, { meta: true }), null);
  assert.equal(rowKeyReducer("j", 1, 3, { ctrl: true }), null);
  assert.equal(rowKeyReducer("a", 1, 3), null);
  assert.equal(rowKeyReducer("Tab", 1, 3), null);
});

test("list shortcuts stay out of text fields but work from checkboxes and links", () => {
  assert.equal(isTextEntryTarget({ tagName: "INPUT", type: "search" }), true);
  assert.equal(isTextEntryTarget({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isTextEntryTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isTextEntryTarget({ tagName: "SELECT" }), true);
  assert.equal(isTextEntryTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTextEntryTarget({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isTextEntryTarget({ tagName: "A" }), false);
  assert.equal(isTextEntryTarget(null), false);
});
