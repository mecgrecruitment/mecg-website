import { test } from "node:test";
import assert from "node:assert/strict";
import { gmailLink, sendingAccount, threadLink, mapHand, nextFollowUp } from "./hand.ts";

test("Gmail links ask for the shared mailbox before opening a draft or thread", () => {
  assert.equal(sendingAccount, "mecgrecruitment@gmail.com");
  const body = "Hi Test,\n\nR&D at 100% + more #1\nThanks";
  for (const link of [gmailLink("a+b@example.test", { step: 1, subject: "A & B", body }), threadLink("a+b@example.test")]) {
    const chooser = new URL(link);
    assert.equal(chooser.origin + chooser.pathname, "https://accounts.google.com/AccountChooser");
    assert.equal(chooser.searchParams.get("Email"), sendingAccount);
    // The nested Gmail link survives whole, and names the account as well.
    const gmail = new URL(chooser.searchParams.get("continue")!);
    assert.equal(gmail.origin + gmail.pathname, "https://mail.google.com/mail/");
    assert.equal(gmail.searchParams.get("authuser"), sendingAccount);
    if (gmail.hash) assert.equal(decodeURIComponent(gmail.hash), "#search/to:a+b@example.test");
    else
      assert.deepEqual(
        [gmail.searchParams.get("to"), gmail.searchParams.get("su"), gmail.searchParams.get("body")],
        ["a+b@example.test", "A & B", body],
      );
  }
});

test("hand emails skip Martin Luther King Jr. Day", () => {
  // Email 1 on Tuesday the 12th: five business days later is the 20th, not the 19th.
  assert.deepEqual(nextFollowUp(["2027-01-12T15:00:00Z", null, null]), { step: 2, day: "2027-01-20" });
  // Email 2 on Friday the 15th: seven business days later is the 27th, not the 26th.
  assert.deepEqual(nextFollowUp(["2027-01-08T15:00:00Z", "2027-01-15T15:00:00Z", null]), { step: 3, day: "2027-01-27" });
  // The three-day gap between colleagues.
  const row = { note: "", address: "b@example.test", others: [{ slot: 1, full_name: "A", person_title: "", sent_1_at: "2027-01-15T15:00:00Z" }] };
  const hand = mapHand(row as never, "", { stage: "Review", blocked: false }, new Date("2027-01-20T15:00:00Z"));
  assert.equal(hand.waitUntil, "2027-01-21");
  // The week after email 3, before the backup is offered.
  const last = { note: "", address: "a@example.test", hold: false, others: [], backup: { address: "c@example.test" }, sent_1_at: "2027-01-04T15:00:00Z", sent_2_at: "2027-01-08T15:00:00Z", sent_3_at: "2027-01-15T15:00:00Z" };
  const ready = (day: string) => mapHand(last as never, "", { stage: "Review", blocked: false }, new Date(day + "T15:00:00Z")).backup?.ready;
  assert.deepEqual([ready("2027-01-26"), ready("2027-01-27")], [false, true]);
});
