import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

test("saving a project can't overwrite another one or copy itself under a new slug", async (t) => {
  const saved: unknown[] = [];
  const slugs = new Map([["taken", "project-1"]]);
  t.mock.module("next/cache", { namedExports: { revalidatePath() {} } });
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => ({ id: "owner" }) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
    from: () => {
      let slug = "";
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => { slug = value; return query; },
        maybeSingle: async () => ({ data: slugs.has(slug) ? { id: slugs.get(slug) } : null, error: null }),
      };
      return query;
    },
    rpc: async (_name: string, args: unknown) => { saved.push(args); return { data: "project-1", error: null }; },
  }) } });
  const { POST } = await import("../../api/admin/projects/route");
  const save = async (project: Record<string, string>) => (await POST(new NextRequest("http://localhost/api/admin/projects", {
    method: "POST", body: JSON.stringify({ action: "SAVE", project }),
  }))).status;

  assert.equal(await save({ id: "", slug: " Taken " }), 409, "new project reusing a slug");
  assert.equal(await save({ id: "project-1", slug: "renamed" }), 409, "saved project with a changed slug");
  assert.deepEqual(saved, []);
  assert.equal(await save({ id: "project-1", slug: "taken" }), 200);
  assert.equal(await save({ id: "", slug: "fresh" }), 200);
  assert.equal(saved.length, 2);
});
