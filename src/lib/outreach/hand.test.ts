import { test } from "node:test";
import assert from "node:assert/strict";
import { applyHand, gmailLink, sendingAccount, threadLink } from "./hand.ts";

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

test("a colleague's no is recorded after someone else replied", async () => {
  const row = {
    slot: 2,
    version: 1,
    sender_id: "U00001",
    sender_name: "Dana",
    first_name: "Dana",
    full_name: "Dana Sample",
    person_title: "",
    address: "dana@example.test",
    note: "",
    sent_1_at: "2026-12-01T15:00:00Z",
  };
  const writes: unknown[] = [];
  const db = Object.assign((first: unknown) => (Array.isArray(first) ? (writes.push(first), []) : first), {});
  const company = { stage: "Replied", blocked: false, hand: row, emails: [], blocks: async () => false };
  const command = { op: "outcome", outcome: "declined", id: "synthetic-1", slot: 2, version: 1 } as const;
  const result = await applyHand(db as never, "U00001", company, command);
  assert.deepEqual([result.stage, result.suppress, writes.length], ["Opted out", true, 1]);
  await assert.rejects(
    applyHand(db as never, "U00001", company, { ...command, outcome: "bounced" }),
    /marked Replied/,
  );
  await assert.rejects(
    applyHand(db as never, "U00001", { ...company, hand: { ...row, sent_1_at: null } }, command),
    /first email as sent/,
  );
});
