import assert from "node:assert/strict";
import test from "node:test";
import { checkinThanksEmail, nextEventAfterCheckin } from "./checkin-thanks";

const event = (id: string, startsAt: string, name = id) => ({ id, name, kind: "GENERAL", startsAt, endsAt: null, location: "Union <Ballroom>", visibility: "PUBLIC" as const });

test("nextEventAfterCheckin skips tonight's event and picks the soonest later one", () => {
  const now = Date.parse("2027-01-20T00:00:00Z");
  const events = [event("later", "2027-01-28T23:00:00Z"), event("tonight", "2027-01-20T00:30:00Z"), event("soon", "2027-01-26T00:30:00Z"), event("past", "2027-01-13T21:00:00Z")];
  assert.equal(nextEventAfterCheckin(events, now)?.id, "soon");
  assert.equal(nextEventAfterCheckin([], now), null);
});

test("checkinThanksEmail names the next event, escapes it and links the application when open", () => {
  const email = checkinThanksEmail({ name: "Jordan  Patel", next: event("e1", "2027-01-26T00:30:00Z", "Panel & Q<A>"), applicationsOpen: true });
  assert.match(email.subject, /Next up: Panel & Q<A>/);
  assert.match(email.html, /Hi Jordan,/);
  assert.match(email.html, /Panel &amp; Q&lt;A&gt;/);
  assert.match(email.html, /Union &lt;Ballroom&gt;/);
  assert.match(email.html, /\/api\/events\/e1\/ics/);
  assert.match(email.html, /Start your application/);
  const quiet = checkinThanksEmail({ name: "", next: null, applicationsOpen: false });
  assert.match(quiet.html, /Hi there,/);
  assert.match(quiet.html, /See all rush dates/);
});
