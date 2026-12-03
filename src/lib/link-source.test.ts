import test from "node:test";
import assert from "node:assert/strict";
import { howHeardWithSource, normalizeLinkSource, slugifyLinkSource } from "./link-source.ts";

test("a link tag is short, lowercase letters, digits and dashes", () => {
  assert.equal(normalizeLinkSource(" Diag-Flyer "), "diag-flyer");
  assert.equal(normalizeLinkSource("ig-story-2"), "ig-story-2");
  for (const bad of ["", "-leading", "has space", "emoji🙂", "a".repeat(49), "x?y", null, 42]) assert.equal(normalizeLinkSource(bad), null);
});

test("a board label becomes a tag", () => {
  assert.equal(slugifyLinkSource("Diag flyer, week 1"), "diag-flyer-week-1");
  assert.equal(slugifyLinkSource("  EECS 183 announcement!! "), "eecs-183-announcement");
  assert.equal(slugifyLinkSource("!!!"), null);
  assert.equal(slugifyLinkSource("a ".repeat(40))?.length && slugifyLinkSource("a ".repeat(40))!.length <= 48, true);
});

test("the tag joins what the student typed without breaking the 200-character limit", () => {
  assert.equal(howHeardWithSource(undefined, "diag-flyer"), "link:diag-flyer");
  assert.equal(howHeardWithSource("A friend", "diag-flyer"), "A friend · link:diag-flyer");
  assert.equal(howHeardWithSource("A friend", null), "A friend");
  const long = "x".repeat(195);
  assert.equal(howHeardWithSource(long, "diag-flyer"), long);
});
