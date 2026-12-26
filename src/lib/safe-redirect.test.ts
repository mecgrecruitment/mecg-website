import assert from "node:assert/strict";
import test from "node:test";
import { validatedRedirect } from "./safe-redirect.ts";

test("same-origin paths are kept", () => {
  for (const value of ["/apply", "/checkin/token-1?from=qr#done", "/checkin/abc%20def", "/applicant?next=%2Fapply"]) {
    assert.equal(validatedRedirect(value), value, value);
  }
});

test("anything that could leave the site is rejected", () => {
  const hostile = [
    undefined, null, "", "apply", " /apply", ["/apply", "/applicant"],
    "https://evil.example", "HTTPS://evil.example", "javascript:alert(1)", "//evil.example", "///evil.example",
    "/\\evil.example", "\\/evil.example", "\\\\evil.example", "/apply\\..\\x",
    "/\t/evil.example", "/\n/evil.example", "/\r\\evil.example", "/\u0000/evil.example", "/apply\u007f",
    "/..//evil.example", "/.//evil.example", "/a/..//evil.example", "/%2e%2e//evil.example", "/.%2E//evil.example",
    "/%2fevil.example", "/%2F%2Fevil.example", "/%5cevil.example", "/%5Cevil.example", "/%09/evil.example",
    "/%0d%0a/evil.example", "/%255Cevil.example", "%2F%2Fevil.example", "%2F%5Cevil.example",
  ];
  for (const value of hostile) {
    assert.equal(validatedRedirect(value), null, JSON.stringify(value));
  }
});

test("the sign-up page's decoded query value is rejected", () => {
  const params = new URLSearchParams("redirect_url=%2F%5Cevil.example");
  assert.equal(validatedRedirect(params.get("redirect_url")), null);
});
