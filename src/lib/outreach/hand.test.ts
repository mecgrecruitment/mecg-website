import { test } from "node:test";
import assert from "node:assert/strict";
import { gmailLink, sendingAccount, threadLink } from "./hand.ts";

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
