import test from "node:test";
import assert from "node:assert/strict";
import { starsFromScore } from "./rubrics.ts";

test("starsFromScore maps the 0..100 round score back onto 1..5 stars", () => {
  assert.equal(starsFromScore(0), 1);
  assert.equal(starsFromScore(82.5), 4.3);
  assert.equal(starsFromScore(100), 5);
});

