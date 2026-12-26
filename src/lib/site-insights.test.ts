import test from "node:test";
import assert from "node:assert/strict";
import { normalizePath, parseUserAgent, referrerHost } from "./site-insights.ts";

test("paths lose record ids and query strings but keep readable slugs", () => {
  assert.equal(normalizePath("/"), "/");
  assert.equal(normalizePath("/join?from=diag#apply"), "/join");
  assert.equal(normalizePath("/admin/rounds/3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b/"), "/admin/rounds/:id");
  assert.equal(normalizePath("/work/supply-chain-strategy-for-healthcare"), "/work/supply-chain-strategy-for-healthcare");
  assert.equal(normalizePath("/checkin/12345"), "/checkin/:id");
  const token = "3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b".repeat(2);
  assert.equal(normalizePath(`/checkin/${token}`), "/checkin/:id");
  assert.equal(normalizePath("https://evil.example/"), null);
});

test("referrers keep only the external host", () => {
  assert.equal(referrerHost("https://www.linkedin.com/feed/?x=1", "mecg.org"), "linkedin.com");
  assert.equal(referrerHost("https://mecg.org/join", "www.mecg.org"), null);
  assert.equal(referrerHost("", "mecg.org"), null);
  assert.equal(referrerHost("not a url", "mecg.org"), null);
});

test("user agents become device, browser and OS, including in-app browsers", () => {
  assert.deepEqual(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), { device: "desktop", browser: "Edge", os: "Windows" });
  assert.deepEqual(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0"), { device: "mobile", browser: "Instagram", os: "iOS" });
  assert.deepEqual(parseUserAgent("Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), { device: "tablet", browser: "Chrome", os: "Android" });
});
