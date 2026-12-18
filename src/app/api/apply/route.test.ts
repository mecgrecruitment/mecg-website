import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

type RpcError = { code?: string; message: string; details?: string };
type RpcResponse = { data: unknown; error: RpcError | null };
type RpcHandlers = Record<string, (args?: Record<string, unknown>) => RpcResponse>;

const VALID_BODY = {
  name: "Ada Lovelace",
  consent: true,
  classYear: "JUNIOR",
  major: "ME",
  uniqname: "adal",
  college: "Engineering",
  gradTerm: "Winter 2027",
  accessibilityNotes: "Step-free access",
  linkedinUrl: "https://linkedin.com/in/ada",
  resumeStoragePath: "11111111-1111-1111-1111-111111111111/cycle/22222222-2222-2222-2222-222222222222.pdf",
  answers: { why_mecg: "Projects" },
};

const FAKE_USER = { id: "u1", email: "ada@umich.edu", name: "Ada", active: true, memberships: [] };

/** The named arguments of rush.cmd_submit_application, from
 * supabase/migrations/20261218150000_mail_jobs.sql. scripts/check-sql.py compares RPC names
 * only and never argument names, so a call carrying an argument the function does not define
 * passes check:sql, tsc and lint and only fails in production as PGRST202, a dead portal.
 * Asserting the key set here is what catches that drift. */
const SUBMIT_APPLICATION_ARGUMENTS = [
  "p_command_id",
  "p_expected_revision",
  "p_cycle_id",
  "p_applicant_name",
  "p_applicant_contact",
  "p_preferred_name",
  "p_phone",
  "p_class_year",
  "p_major",
  "p_linkedin_url",
  "p_resume_storage_path",
  "p_answers",
  "p_consent",
  "p_uniqname",
  "p_college",
  "p_grad_term",
  "p_accessibility_notes",
];

async function importRoute(testCase: string) {
  const specifier = `./route.ts?case=${testCase}`;
  return import(specifier) as Promise<typeof import("./route.ts")>;
}

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/apply", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ ...(body && typeof body === "object" ? body : {}), expectedRevision: null, cycleId: "cycle" }),
  });
}

function fakeSupabaseClient(handlers: RpcHandlers) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    client: {
      rpc: async (name: string, args?: Record<string, unknown>): Promise<RpcResponse> => {
        calls.push({ name, args });
        const handler = handlers[name];
        if (!handler) throw new Error(`unexpected rpc call: ${name}`);
        return handler(args);
      },
    },
  };
}

function mockCommon(t: test.TestContext, client: unknown, options: {
  rateLimitStatus?: "allowed" | "limited" | "unavailable";
  schedule?: (input: unknown) => void;
} = {}) {
  void options.schedule;
  const rateLimitKeys: string[] = [];
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => client } });
  t.mock.module("@/lib/kernel/drain-soon", { namedExports: { drainSoon: (kinds: string[]) => (options.schedule ?? (() => undefined))(kinds) } });
  t.mock.module("@/lib/rate-limit", {
    namedExports: {
      checkRateLimitStatus: async (key: string) => { rateLimitKeys.push(key); return options.rateLimitStatus ?? "allowed"; },
      clientIp: () => "203.0.113.7",
    },
  });
  return rateLimitKeys;
}

test("POST /api/apply rejects an empty submission ID without scheduling a receipt", async (t) => {
  const { client } = fakeSupabaseClient({ cmd_submit_application: () => ({ data: { applicationId: "", submittedNow: true }, error: null }) });
  let receipts = 0;
  mockCommon(t, client, { schedule: () => { receipts += 1; } });
  const { POST } = await importRoute("empty-submission-id");
  const response = await POST(postRequest(VALID_BODY));
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, "INVALID_SUBMISSION_RESPONSE");
  assert.equal(receipts, 0);
});

// The per-user key alone is not a ceiling: with user.id in the bucket name the
// IP is only a discriminator, so N minted accounts on one host buy N buckets.
test("POST /api/apply rate limits per user and per IP, not either alone", async (t) => {
  const { client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: { applicationId: "application-1", submittedNow: false }, error: null }),
  });
  const keys = mockCommon(t, client);
  const { POST } = await importRoute("rate-limit-key");
  await POST(postRequest(VALID_BODY));
  assert.deepEqual(keys, ["apply:u1:203.0.113.7", "apply-ip:203.0.113.7"]);
});

test("POST /api/apply returns 401 when unauthenticated", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => null } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("401");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "Sign in before applying");
});

test("POST /api/apply returns 503 rather than 401 when authentication dependencies fail", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => { throw new Error("profile query unavailable"); } } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("auth-unavailable");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "AUTH_SERVICE_UNAVAILABLE");
  assert.equal(res.headers.get("retry-after"), "30");
});

test("POST /api/apply rejects declared payloads over 64 KiB before parsing", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("413");
  const request = postRequest(VALID_BODY, { "content-length": String(64 * 1024 + 1) });
  t.mock.method(request, "json", async () => { throw new Error("json should not be read"); });
  const res = await POST(request);
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error, "Application payload is too large");
});

test("POST /api/apply rejects streamed payloads over 64 KiB without Content-Length", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("streamed-413");
  const request = new NextRequest("http://localhost/api/apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ padding: "x".repeat(64 * 1024) }),
  });
  assert.equal(request.headers.has("content-length"), false);
  const res = await POST(request);
  assert.equal(res.status, 413);
  assert.equal((await res.json()).error, "Application payload is too large");
});

test("POST /api/apply rejects malformed JSON safely", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("malformed-json");
  const request = new NextRequest("http://localhost/api/apply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json",
  });
  const res = await POST(request);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "Invalid application payload");
});

test("POST /api/apply returns 400 when required fields are missing", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => FAKE_USER } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { POST } = await importRoute("400");
  const { major, ...withoutMajor } = VALID_BODY;
  void major;
  const res = await POST(postRequest(withoutMajor));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "A valid name, resume, answers, and consent are required");
});

test("POST /api/apply returns 429 without persisting when rate limited", async (t) => {
  const { calls, client } = fakeSupabaseClient({});
  mockCommon(t, client, { rateLimitStatus: "limited" });
  const { POST } = await importRoute("429");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 429);
  assert.equal((await res.json()).code, "RATE_LIMITED");
  assert.equal(res.headers.get("retry-after"), "3600");
  assert.deepEqual(calls, []);
});

test("POST /api/apply returns 503 when rate limiting is unavailable", async (t) => {
  const { calls, client } = fakeSupabaseClient({});
  mockCommon(t, client, { rateLimitStatus: "unavailable" });
  const { POST } = await importRoute("limiter-unavailable");
  const res = await POST(postRequest(VALID_BODY, { "x-request-id": "apply-test-1" }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "SERVICE_UNAVAILABLE");
  assert.equal(res.headers.get("x-request-id"), "apply-test-1");
  assert.equal(res.headers.get("retry-after"), "30");
  assert.deepEqual(calls, []);
});

test("POST /api/apply submits all fields in one persistence call", async (t) => {
  const { calls, client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: { applicationId: "application-1", submittedNow: true }, error: null }),
  });
  mockCommon(t, client);
  const { POST } = await importRoute("success");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { applicationId: "application-1" });
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0].args ?? {}), SUBMIT_APPLICATION_ARGUMENTS);
  const { p_command_id: commandId, ...rest } = calls[0].args ?? {};
  assert.match(String(commandId), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(calls[0].name, "cmd_submit_application");
  assert.deepEqual(rest, {
    p_expected_revision: null,
    p_cycle_id: "cycle",
    p_applicant_name: "Ada Lovelace",
    p_applicant_contact: "ada@umich.edu",
    p_preferred_name: undefined,
    p_phone: undefined,
    p_class_year: "JUNIOR",
    p_major: "ME",
    p_linkedin_url: "https://linkedin.com/in/ada",
    p_resume_storage_path: VALID_BODY.resumeStoragePath,
    p_answers: { why_mecg: "Projects" },
    p_consent: true,
    p_uniqname: "adal",
    p_college: "Engineering",
    p_grad_term: "Winter 2027",
    p_accessibility_notes: "Step-free access",
  });
});

test("POST /api/apply does not resend confirmation for an idempotent retry", async (t) => {
  const { calls, client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: { applicationId: "application-1", submittedNow: false }, error: null }),
  });
  mockCommon(t, client);
  const { POST } = await importRoute("retry");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { applicationId: "application-1" });
  assert.equal(calls.length, 1);
});

test("POST /api/apply fails closed when the revision-aware RPC is absent", async (t) => {
  const scheduled: unknown[] = [];
  const { calls, client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: null, error: { code: "PGRST202", message: "function missing" } }),
  });
  mockCommon(t, client, { schedule: (input) => scheduled.push(input) });
  const { POST } = await importRoute("missing-cas-database");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 500);
  assert.deepEqual(calls.map((call) => call.name), ["cmd_submit_application"]);
  assert.deepEqual(scheduled, []);
});

test("POST /api/apply maps RPC failures without leaking database messages", async (t) => {
  const secret = "duplicate normalized_contact ada@umich.edu";
  const { client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: null, error: { code: "23505", message: secret } }),
  });
  mockCommon(t, client);
  t.mock.method(console, "error", () => undefined);
  const { POST } = await importRoute("rpc-failure");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.code, "APPLICANT_IDENTITY_CONFLICT");
  assert.equal(JSON.stringify(body).includes(secret), false);
});

test("POST /api/apply returns a generic error for unknown RPC failures", async (t) => {
  const { client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: null, error: { code: "XX000", message: "internal table detail" } }),
  });
  mockCommon(t, client);
  t.mock.method(console, "error", () => undefined);
  const { POST } = await importRoute("unknown-rpc-failure");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 500);
  assert.equal((await res.json()).code, "SUBMISSION_FAILED");
});

test("POST /api/apply does not wait for notification delivery after commit", async (t) => {
  const { calls, client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: { applicationId: "application-2", submittedNow: true }, error: null }),
  });
  mockCommon(t, client);
  const { POST } = await importRoute("email-failure");
  const res = await POST(postRequest(VALID_BODY));
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { applicationId: "application-2" });
  assert.equal(calls.length, 1);
});

test("POST /api/apply returns the newer draft when the submission revision is stale", async (t) => {
  const { client } = fakeSupabaseClient({ cmd_submit_application: () => ({ data: null, error: { code: "40001", message: "draft revision conflict", details: JSON.stringify({ kind: "conflict", draft: null }) } as RpcError }) });
  const scheduled: unknown[] = [];
  mockCommon(t, client, { schedule: (input) => scheduled.push(input) });
  const { POST } = await importRoute("stale-submit");
  const response = await POST(postRequest(VALID_BODY));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, "DRAFT_REVISION_CONFLICT");
  assert.equal(body.kind, "conflict");
  assert.deepEqual(scheduled, []);
});

test("POST /api/apply passes the client's Idempotency-Key through so a retry replays the same command", async (t) => {
  const key = "7f9b2f0e-5c1d-4b7a-9c53-0e5f0c1a2b3d";
  const { calls, client } = fakeSupabaseClient({
    cmd_submit_application: () => ({ data: { applicationId: "application-1", submittedNow: true }, error: null }),
  });
  mockCommon(t, client);
  const { POST } = await importRoute("idempotency-key");
  const first = await POST(postRequest(VALID_BODY, { "idempotency-key": key }));
  const retry = await POST(postRequest(VALID_BODY, { "idempotency-key": key.toUpperCase() }));
  assert.equal(first.status, 201);
  assert.equal(retry.status, 201);
  assert.deepEqual(calls.map((call) => call.args?.p_command_id), [key, key]);
});

test("POST /api/apply rejects a malformed Idempotency-Key before touching the database", async (t) => {
  const { calls, client } = fakeSupabaseClient({});
  mockCommon(t, client);
  const { POST } = await importRoute("bad-idempotency-key");
  const res = await POST(postRequest(VALID_BODY, { "idempotency-key": "not-a-uuid" }));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, "INVALID_IDEMPOTENCY_KEY");
  assert.deepEqual(calls, []);
});

test("POST /api/apply only nudges the receipt drain for a new submission", async (t) => {
  const nudged: unknown[] = [];
  const { client } = fakeSupabaseClient({
    cmd_submit_application: (args) => ({ data: { applicationId: "application-1", submittedNow: args?.p_cycle_id === "cycle" }, error: null }),
  });
  mockCommon(t, client, { schedule: (kinds) => nudged.push(kinds) });
  const { POST } = await importRoute("nudge-new-only");
  assert.equal((await POST(postRequest(VALID_BODY))).status, 201);
  assert.deepEqual(nudged, [["mail.application_receipt"]]);
});

test("POST /api/apply requires the revision contract even for otherwise valid legacy submissions", async (t) => {
  const { calls, client } = fakeSupabaseClient({});
  mockCommon(t, client);
  const { POST } = await importRoute("missing-submit-revision");
  const response = await POST(new NextRequest("http://localhost/api/apply", { method: "POST", body: JSON.stringify(VALID_BODY) }));
  assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
});
