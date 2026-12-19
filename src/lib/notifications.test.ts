import test from "node:test";
import assert from "node:assert/strict";
import { renderNotificationEmail } from "./notifications.ts";
import { JobError } from "./kernel/job-types.ts";

const base = { recipient: "applicant@example.com", templateVersion: 1, attemptCount: 1, applicantName: "<Applicant>" };

test("a decision email escapes the applicant name and goes to the recipient", () => {
  const mail = renderNotificationEmail({ ...base, id: "n1", templateKey: "DECISION_RELEASED", idempotencyKey: "decision-release:d1", decisionOutcome: "OFFER" });
  assert.equal(mail.to, "applicant@example.com");
  assert.equal(mail.subject, "Your MECG rush decision: offer");
  assert.match(mail.html, /&lt;Applicant&gt;/);
  assert.doesNotMatch(mail.html, /<Applicant>/);
});

test("an application receipt links to the applicant portal", () => {
  const mail = renderNotificationEmail({ ...base, id: "n2", templateKey: "APPLICATION_RECEIVED", idempotencyKey: "application-received:a1" });
  assert.equal(mail.subject, "We received your MECG application");
  assert.match(mail.html, /View your application/);
  assert.match(mail.html, /&lt;Applicant&gt;/);
});

test("an event cancellation names the event and escapes it", () => {
  const mail = renderNotificationEmail({
    ...base, id: "n3", templateKey: "EVENT_CANCELLED", idempotencyKey: "event-cancelled:e1:a1",
    eventName: "Meet & Greet", eventStartsAt: "2026-09-10T22:00:00Z", eventLocation: "Ross",
  });
  assert.match(mail.subject, /Meet & Greet/);
  assert.match(mail.html, /Meet &amp; Greet/);
  assert.match(mail.html, /at Ross/);
});

test("a Speed Dating invitation escapes the round name and shows the timing", () => {
  const mail = renderNotificationEmail({
    ...base, id: "n4", templateKey: "SPEED_DATING_INVITATION", idempotencyKey: "speed-dating-invitation:p1",
    roundName: "Speed <Dating>", roundOpensAt: "2026-09-10T22:00:00Z", roundClosesAt: "2026-09-11T02:00:00Z",
  });
  assert.equal(mail.subject, "You're invited to MECG Speed Dating");
  assert.match(mail.html, /Speed &lt;Dating&gt;/);
  assert.match(mail.html, /View next steps/);
  assert.match(mail.html, /opens .* and closes/);
});

test("an evaluator assignment goes to the Speed Dating workspace", () => {
  const mail = renderNotificationEmail({
    ...base, recipient: "evaluator@example.com", id: "n5", templateKey: "EVALUATION_ASSIGNED", idempotencyKey: "evaluation-assigned:a1",
    evaluatorName: "<Evaluator>", roundName: "Speed Dating", roundOpensAt: null, roundClosesAt: "2026-09-11T02:00:00Z", assignmentId: "a1",
  });
  assert.equal(mail.subject, "New MECG Speed Dating evaluation");
  assert.match(mail.html, /&lt;Evaluator&gt;/);
  assert.match(mail.html, /Open Speed Dating/);
});

test("a malformed timestamp is a permanent failure and renders nothing", () => {
  const malformed = {
    ...base, id: "n6", templateKey: "SPEED_DATING_INVITATION", idempotencyKey: "speed-dating-invitation:bad",
    applicantName: "Applicant", roundName: "Speed Dating", roundOpensAt: "not-a-timestamp", roundClosesAt: null,
  };
  assert.throws(() => renderNotificationEmail(malformed), (error: unknown) => error instanceof JobError && error.permanent && error.category === "INVALID_CONTEXT");
  assert.throws(() => renderNotificationEmail(null), JobError);
});
