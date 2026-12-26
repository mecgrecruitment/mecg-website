import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const SESSION = { issuer: "https://clerk.mecg.test", subject: "user_1" };
const SIGNED_URL = "https://storage.example/resumes/signed.pdf";

async function importRoute(testCase: string) {
  return import(`./route.ts?case=${testCase}`) as Promise<typeof import("./route.ts")>;
}

function getRequest() {
  return new NextRequest("http://localhost/api/member/screening/assignment-1/resume");
}

const params = Promise.resolve({ assignmentId: "assignment-1" });

function client(rpcResult: { data: unknown; error: unknown }) {
  return {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      assert.equal(name, "authorize_screening_resume");
      assert.deepEqual(args, { target_assignment_id: "assignment-1" });
      return rpcResult;
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: SIGNED_URL }, error: null }) }) },
  };
}

test("GET screening resume returns 401 when signed out", async (t) => {
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => null } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => { throw new Error("createClient should not be called"); } },
  });
  const { GET } = await importRoute("401");
  const res = await GET(getRequest(), { params });
  assert.equal(res.status, 401);
});

test("GET screening resume returns 404 when the RPC reports P0002", async (t) => {
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => SESSION } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => client({ data: null, error: { code: "P0002", message: "not found" } }) },
  });
  t.mock.method(console, "error", () => {});
  const { GET } = await importRoute("404");
  const res = await GET(getRequest(), { params });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "Not found");
});

test("GET screening resume reports a failed authorization check as 503, not Forbidden", async (t) => {
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => SESSION } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => client({ data: null, error: { code: "XX000", message: "failed" } }) },
  });
  t.mock.method(console, "error", () => {});
  const { GET } = await importRoute("503");
  assert.equal((await GET(getRequest(), { params })).status, 503);
});

test("GET screening resume proxies the signed URL's bytes as an inline PDF", async (t) => {
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => SESSION } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => client({ data: "cycle-1/app-1/resume.pdf", error: null }) },
  });
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    assert.equal(String(input), SIGNED_URL);
    return new Response("%PDF-1.4 bytes", { status: 200, headers: { "content-type": "application/octet-stream" } });
  });
  const { GET } = await importRoute("200");
  const res = await GET(getRequest(), { params });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.equal(res.headers.get("content-disposition"), 'inline; filename="resume.pdf"');
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(await res.text(), "%PDF-1.4 bytes");
});

test("GET screening resume returns 502 when storage refuses the signed URL", async (t) => {
  t.mock.module("@/lib/identity/clerk-server", { namedExports: { verifiedSession: async () => SESSION } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => client({ data: "cycle-1/app-1/resume.pdf", error: null }) },
  });
  t.mock.method(globalThis, "fetch", async () => new Response("denied", { status: 403 }));
  t.mock.method(console, "error", () => {});
  const { GET } = await importRoute("502");
  const res = await GET(getRequest(), { params });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "The resume is temporarily unavailable");
});
