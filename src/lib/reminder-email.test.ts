import assert from "node:assert/strict";
import test from "node:test";
import { reminderEmail } from "./reminder-email";

test("reminderEmail writes the draft nudge with the deadline and a link to /apply", () => {
  const email = reminderEmail({ kind: "APPLICATION_DRAFT", name: "Sam <Rivera>", detail: "Winter 2027" }, "Friday, January 29, 2027 at 3:00 PM");
  assert.match(email.subject, /still a draft/);
  assert.match(email.html, /Hi Sam,/);
  assert.match(email.html, /Winter 2027/);
  assert.match(email.html, /mecgmichigan\.com\/apply/);
});

test("reminderEmail keeps the evaluation reminder unchanged", () => {
  const email = reminderEmail({ kind: "EVALUATION_DUE", name: "Morgan", detail: "Speed Dating" }, "tomorrow");
  assert.equal(email.subject, "Evaluations for Speed Dating close tomorrow");
  assert.match(email.html, /\/member/);
});
