import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const params = Promise.resolve({ assignmentId: "synthetic-assignment", documentId: "synthetic-document" });
const request = new NextRequest("http://localhost/api/member/evaluations/synthetic-assignment/documents/synthetic-document");

function importRoute(scenario: string): Promise<typeof import("./route")> {
  return import(`./route.ts?case=${scenario}`);
}

test("a take-home download with a denied assignment never signs a file", async (t) => {
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({ id: "synthetic-reviewer" }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async () => ({ data: null, error: { code: "42501" } }),
  }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => assert.fail("denied file was signed") } });

  const { GET } = await importRoute("denied");
  assert.equal((await GET(request, { params })).status, 403);
});

test("a take-home download streams the authorized key as a private attachment", async (t) => {
  const signed = "https://storage.example/synthetic-download";
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({ id: "synthetic-reviewer" }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      assert.equal(name, "authorize_take_home_review_file");
      assert.deepEqual(args, { target_assignment_id: "synthetic-assignment", target_document_id: "synthetic-document" });
      return { data: [{ object_path: "synthetic/storage-key", file_name: "Synthèse's notes" }], error: null };
    },
  }) } });
  t.mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => ({
    storage: { from: (bucket: string) => ({ createSignedUrl: async (path: string, seconds: number) => {
      assert.equal(bucket, "take-home");
      assert.equal(path, "synthetic/storage-key");
      assert.equal(seconds, 60);
      return { data: { signedUrl: signed }, error: null };
    } }) },
  }) } });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, signed);
    return new Response("Synthetic submitted evidence");
  });

  const { GET } = await importRoute("success");
  const response = await GET(request, { params });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Content-Type"), "application/octet-stream");
  assert.equal(response.headers.get("Content-Disposition"), "attachment; filename*=UTF-8''Synth%C3%A8se%27s%20notes");
  assert.equal(response.headers.get("Location"), null);
  assert.equal(await response.text(), "Synthetic submitted evidence");
});
