import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

const applicationId = "synthetic-application";
const path = "synthetic-application/photo.webp";
const signedUrl = "https://storage.example/signed-photo?token=synthetic";
const request = new NextRequest(`http://localhost/api/admin/applications/${applicationId}/headshot`);
const context = { params: Promise.resolve({ id: applicationId }) };

function importRoute(testCase: string) {
  return import(`./applications/[id]/headshot/route.ts?case=${testCase}`) as Promise<typeof import("./applications/[id]/headshot/route.ts")>;
}

test("a denied headshot request never creates a service client", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({ id: "synthetic-reviewer" }) } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => ({ rpc: async () => ({ data: null, error: { code: "42501" } }) }) },
  });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("Unexpected privileged read") } });
  const { GET } = await importRoute("denied");

  assert.equal((await GET(request, context)).status, 403);
});

test("an authorized headshot stays same-origin and receives a short-lived storage credential", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({ id: "synthetic-reviewer" }) } });
  t.mock.module("@/lib/supabase/server", {
    namedExports: { createClient: async () => ({
      rpc(name: string, args: unknown) {
        assert.equal(name, "authorize_headshot_access");
        assert.deepEqual(args, { target_application_id: applicationId });
        return { data: path, error: null };
      },
    }) },
  });
  t.mock.module("@/lib/supabase/admin", {
    namedExports: { createAdminClient: () => ({
      storage: {
        from(bucket: string) {
          assert.equal(bucket, "candidate-photos");
          return {
            createSignedUrl(objectPath: string, seconds: number) {
              assert.equal(objectPath, path);
              assert.equal(seconds, 60);
              return { data: { signedUrl }, error: null };
            },
          };
        },
      },
    }) },
  });
  t.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    assert.equal(input, signedUrl);
    assert.equal(options.cache, "no-store");
    return new Response("synthetic image bytes", { headers: { location: signedUrl } });
  });
  const { GET } = await importRoute("authorized");
  const response = await GET(request, context);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(await response.text(), "synthetic image bytes");
});
