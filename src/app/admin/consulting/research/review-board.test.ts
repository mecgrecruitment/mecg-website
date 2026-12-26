import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The duplicate label only appears after a click, and there is no DOM here, so
// this reads the source: queue options must be keyed by their unique key.
test("review queue options are keyed by key, since two labels can match", () => {
  const source = readFileSync(new URL("./review-board.tsx", import.meta.url), "utf8");
  assert.match(source, /<option key=\{s\.key\}/);
});
