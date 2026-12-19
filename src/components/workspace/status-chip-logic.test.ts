import assert from "node:assert/strict";
import test from "node:test";
import { PIPELINE_STATUSES } from "@/lib/workflow";
import { chipSpec } from "./status-chip-logic.ts";

test("every pipeline status has a real label, never the raw enum", () => {
  for (const status of PIPELINE_STATUSES) {
    const spec = chipSpec("application", status);
    assert.notEqual(spec.label, status, status);
    assert.doesNotMatch(spec.label, /_/, status);
  }
});

test("orange (action) is reserved for work that needs someone, and never the only signal", () => {
  const actionStatuses = PIPELINE_STATUSES.filter((status) => chipSpec("application", status).tone === "action");
  assert.deepEqual(actionStatuses, ["FINAL_REVIEW"]);
  assert.equal(chipSpec("resume", "MISSING").tone, "warning");
  assert.notEqual(chipSpec("resume", "MISSING").tone, "action");
});

test("states that share a colour family still differ by glyph", () => {
  assert.notEqual(chipSpec("application", "REJECTED").glyph, chipSpec("application", "OFFERED").glyph);
  assert.notEqual(chipSpec("application", "NEEDS_INFO").glyph, chipSpec("application", "SUBMITTED").glyph);
  assert.notEqual(chipSpec("application", "FINAL_REVIEW").glyph, chipSpec("application", "ELIGIBLE").glyph);
});

test("resume chips cover on file, missing and hidden for blind review", () => {
  assert.deepEqual(chipSpec("resume", "ON_FILE"), { label: "Resume on file", tone: "neutral", glyph: "check" });
  assert.equal(chipSpec("resume", "MISSING").label, "Missing resume");
  assert.match(chipSpec("resume", "HIDDEN").label, /blind/i);
});

test("evaluation and decision statuses map, and an unknown value degrades to a neutral chip", () => {
  assert.equal(chipSpec("evaluation", "LOCKED").tone, "positive");
  assert.equal(chipSpec("evaluation", "VOID").tone, "negative");
  assert.equal(chipSpec("decision", "RELEASED").tone, "positive");
  assert.equal(chipSpec("decision", "APPROVED").tone, "action");
  const unknown = chipSpec("application", "SOMETHING_NEW");
  assert.equal(unknown.tone, "neutral");
  assert.equal(unknown.label, "Something new");
});

test("round and event statuses use their own labels, never the raw enum", () => {
  for (const status of ["DRAFT", "PUBLISHED", "ACTIVE", "FROZEN", "FINALIZED", "ARCHIVED"]) {
    const spec = chipSpec("round", status);
    assert.notEqual(spec.label, status, status);
    assert.doesNotMatch(spec.label, /_/, status);
  }
  for (const status of ["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED"]) assert.notEqual(chipSpec("event", status).label, status, status);
  assert.equal(chipSpec("round", "ACTIVE").tone, "progress");
  assert.notEqual(chipSpec("round", "FINALIZED").glyph, chipSpec("round", "ACTIVE").glyph);
  assert.equal(chipSpec("event", "CANCELLED").tone, "negative");
});
