import assert from "node:assert/strict";
import test from "node:test";
import { mergeDossierActivity } from "./dossier-activity.ts";

const at = "2026-12-19T12:00:00Z";
const legacy = (id: number, action: string, resource = "Application", resourceId = "application") => ({
  id, actor_id: "viewer", action, resource, resource_id: resourceId, created_at: at,
});
const event = (id: number, eventType: string, aggregateType = "application", aggregateId = "application") => ({
  id, actor_id: "viewer", event_type: eventType, aggregate_type: aggregateType, aggregate_id: aggregateId, occurred_at: at, data: {},
});

test("keeps legacy-only and recurring history and uses the event log for unique decision milestones", () => {
  const activity = mergeDossierActivity([
    legacy(1, "APPLICATION_STATUS_CHANGED"),
    legacy(2, "APPLICATION_STATUS_CHANGED"),
    legacy(3, "RESUME_VIEWED"),
    legacy(4, "DECISION_RELEASED", "Decision", "decision"),
    legacy(5, "DECISION_CREATED", "Decision", "older-decision"),
  ], [
    { ...event(1, "application.status_set"), data: { from: "SUBMITTED", to: "ELIGIBLE" } },
    event(2, "decision.released", "decision", "decision"),
  ], true);
  assert.deepEqual(activity.map(({ id }) => id), ["audit:1", "audit:2", "audit:3", "audit:5", "event:2"]);
  assert.equal(activity.at(-1)?.label, "Decision released");
});

test("uses visible command events when there is no visible audit row and ignores no-op changes", () => {
  const activity = mergeDossierActivity([], [
    { ...event(1, "application.status_set"), data: { from: "ELIGIBLE", to: "ELIGIBLE" } },
    event(2, "application.submitted"),
    event(3, "offer.accepted"),
  ], true);
  assert.deepEqual(activity.map(({ id, label }) => [id, label]), [
    ["event:2", "Application submitted"], ["event:3", "Offer response recorded"],
  ]);
});

test("withholds decision, offer, and ballot activity from both sources for non-panel viewers", () => {
  const activity = mergeDossierActivity([
    legacy(1, "APPLICATION_SUBMITTED"),
    legacy(2, "DECISION_RELEASED", "Decision", "decision"),
    legacy(3, "OFFER_RESPONSE"),
    legacy(4, "HASH_BALLOT_SEALED"),
  ], [
    event(1, "decision.released", "decision", "decision"),
    event(2, "offer.accepted"),
    event(3, "hash.ballot_seal"),
  ], false);
  assert.deepEqual(activity.map(({ id }) => id), ["audit:1"]);
});
