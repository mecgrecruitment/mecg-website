import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const marketing = new URL("./", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, marketing), "utf8");

// [data-marketing] wraps the whole page. A :has() on it restyles every element on each animation frame, which cost
// phones about six times the style work while scrolling Home. Match across the page's siblings with ~ instead.
test("no marketing stylesheet hangs :has() on the page wrapper", () => {
  const sheets = readdirSync(marketing, { recursive: true, encoding: "utf8" }).filter(name => name.endsWith(".css"));
  assert.ok(sheets.includes("rush.css"));
  for (const sheet of sheets) {
    const rules = read(sheet).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(rules, /\[data-marketing\](?::not\([^)]*\))*:has\(/, sheet);
  }
});

test("board portraits go through the image optimizer", () => {
  for (const file of ["contact/page.tsx", "../../components/rush/board-portraits.tsx"]) assert.doesNotMatch(read(file), /\bunoptimized\b/, file);
});
