// End-to-end route checks with only the external identity, storage and data
// services replaced. No credentials, site sessions, or networks are used.
import { test } from "node:test";
import assert from "node:assert/strict";
import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { fingerprint } from "./database.ts";
import { approver } from "../../../scripts/outreach/v2/synthetic.ts";

test("Website, role and Google checks guard the actual outreach routes", async (t) => {
  const origin = "https://board.example.test";
  const endpoint = origin + "/api/member/outreach";
  const secret = randomBytes(32).toString("hex");
  const fixture = { ...approver, active: true, memberships: [{ active: true, cycleId: "test-cycle" }] };
  const original = process.env.MECG_OUTREACH_ENABLED;
  t.after(() => {
    if (original === undefined) delete process.env.MECG_OUTREACH_ENABLED;
    else process.env.MECG_OUTREACH_ENABLED = original;
  });
  let member: typeof fixture | null = null;
  let registered = false,
    eligible = true,
    verified = true,
    oauthCalls = 0,
    lookups = 0,
    packets = 0,
    reads = 0;
  let university = fixture.email;
  let sessionId = "synthetic-session";
  const jar = new Map<string, string>();
  const sql = {
    begin: async (
      _mode: string,
      run: (query: (strings: TemplateStringsArray) => Promise<unknown[]>) => unknown,
    ) =>
      run(async (strings) => {
        if (!strings[0].includes("select * from users")) return [];
        lookups++;
        return registered
          ? [
              {
                id: fixture.id,
                active: true,
                email_digest: fingerprint(secret, "user", fixture.email),
                role: "admin",
                display_name: fixture.name,
                approver: true,
                principal: false,
                revision: 1,
              },
            ]
          : [];
      }),
  };
  const denied = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Network disabled");
  });
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => member } });
  t.mock.module("@/lib/workspace-cycle", {
    namedExports: { selectWorkspaceMembership: async () => (eligible ? fixture.memberships[0] : null) },
  });
  t.mock.module("next/headers", {
    namedExports: {
      cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }),
    },
  });
  t.mock.module("@clerk/nextjs/server", {
    namedExports: {
      auth: async () => ({ sessionId, userId: fixture.id }),
      currentUser: async () => ({
        id: fixture.id,
        primaryEmailAddress: {
          emailAddress: fixture.email,
          verification: { status: verified ? "verified" : "unverified" },
        },
      }),
    },
  });
  t.mock.module("./runtime.ts", {
    namedExports: {
      secret: (name: string) => (name === "ORIGIN" ? origin : secret),
      runtimeFor: () => ({ key: secret, sql, now: () => new Date(), test: true, connected: false }),
    },
  });
  t.mock.module("./workspace.ts", {
    namedExports: {
      readWorkspace: async () => {
        reads++;
        return { rows: [] };
      },
      readCompany: async () => {
        reads++;
        return { id: "sample-001" };
      },
      mutate: async () => assert.fail("Unexpected mutation"),
      query: { safeParse: (data: unknown) => ({ success: true, data }) },
    },
  });
  t.mock.module("./attachments.ts", {
    namedExports: {
      attach: async () => assert.fail("Unexpected attachment"),
      download: async () => {
        packets++;
        return { name: "sample.pdf", bytes: new Uint8Array([1, 2]), type: "application/pdf" };
      },
    },
  });
  t.mock.module("openid-client", {
    namedExports: {
      discovery: async () => {
        oauthCalls++;
        return {};
      },
      randomState: () => "sample-state",
      randomNonce: () => "sample-nonce",
      randomPKCECodeVerifier: () => "sample-verifier",
      calculatePKCECodeChallenge: async () => "sample-challenge",
      buildAuthorizationUrl: (_config: unknown, params: Record<string, string>) =>
        new URL("https://id.example.test/authorize?" + new URLSearchParams(params)),
      authorizationCodeGrant: async (_config: unknown, _callback: URL, checks: Record<string, string>) => {
        assert.equal(checks.expectedNonce, "sample-nonce");
        assert.equal(checks.expectedState, "sample-state");
        assert.equal(checks.pkceCodeVerifier, "sample-verifier");
        return { claims: () => ({ hd: "umich.edu", email_verified: true, email: university }) };
      },
    },
  });
  const { POST } = await import("../../app/api/member/outreach/route.ts");
  const packet = await import("../../app/api/member/outreach/packet/route.ts");
  const identity = await import("../../app/api/member/outreach/identity/route.ts");
  const session = await import("./session.ts");
  const request = (content = "application/json", site = origin, query = { op: "workspace" }) =>
    new Request(endpoint, {
      method: "POST",
      headers: { "content-type": content, origin: site, "x-mecg-workspace": "outreach" },
      body: JSON.stringify(query),
    });
  const pdf = () => packet.GET(new Request(endpoint + "/packet?kind=packet&id=test"));
  const login = (callback = false) =>
    identity.GET(new Request(endpoint + "/identity" + (callback ? "?code=mock&state=sample-state" : "")));
  const privateStatus = (r: Response, expected: number) => {
    assert.equal(r.status, expected);
    assert.match(r.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  };
  delete process.env.MECG_OUTREACH_ENABLED;
  privateStatus(await pdf(), 404);
  process.env.MECG_OUTREACH_ENABLED = "true";
  privateStatus(await POST(request()), 401);
  privateStatus(await pdf(), 401);
  privateStatus(await packet.POST(request("multipart/form-data")), 401);
  privateStatus(await login(), 403);
  assert.equal(lookups, 0);
  member = { ...fixture, active: false };
  privateStatus(await POST(request()), 403);
  member = { ...fixture, email: ["synthetic", "example.test"].join("@") };
  privateStatus(await pdf(), 403);
  assert.equal(lookups, 0);
  member = fixture;
  privateStatus(await login(), 403);
  assert.equal(oauthCalls, 0);
  registered = true;
  eligible = false;
  privateStatus(await pdf(), 403);
  eligible = true;
  verified = false;
  privateStatus(await POST(request()), 403);
  verified = true;
  privateStatus(await pdf(), 403);
  privateStatus(await POST(request()), 403);
  privateStatus(await POST(request("application/json", "https://other.example.test")), 403);
  privateStatus(await POST(request("text/plain")), 415);
  assert.equal(reads + packets, 0);
  const initial = await login();
  privateStatus(initial, 307);
  assert.ok(initial instanceof NextResponse);
  const flow = initial.cookies.get(session.flowCookie)!;
  assert.ok(flow.httpOnly && flow.secure && flow.sameSite === "lax");
  jar.set(flow.name, flow.value);
  university = ["different", "umich.edu"].join("@");
  privateStatus(await login(true), 403);
  assert.equal(packets + reads, 0);
  university = fixture.email;
  const callback = await login(true);
  privateStatus(callback, 307);
  assert.equal(callback.headers.get("location"), origin + "/member/outreach");
  assert.ok(callback instanceof NextResponse);
  const ticket = callback.cookies.get(session.authCookie)!;
  assert.ok(ticket.httpOnly && ticket.secure && ticket.maxAge === 8 * 3600);
  jar.set(ticket.name, ticket.value);
  privateStatus(await POST(request()), 200);
  privateStatus(await POST(request("application/json", origin, { op: "company" })), 200);
  privateStatus(await pdf(), 200);
  assert.equal(reads, 2);
  assert.equal(packets, 1);
  sessionId = "another-session";
  privateStatus(await pdf(), 403);
  sessionId = "synthetic-session";
  registered = false;
  privateStatus(await POST(request()), 403);
  assert.equal(reads + packets, 3);
  assert.equal(denied.mock.callCount(), 0);
});
