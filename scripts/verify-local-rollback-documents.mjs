// Run from the app checkout being exercised, with that checkout's ESM loader.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { photoBytes, syntheticPdf } from "./lib/local-release-documents.mjs";
import { localReleaseClient, localReleaseTarget, result } from "./lib/local-release-target.mjs";

const [directory, phase] = process.argv.slice(2);
assert.ok(["baseline", "rollback", "release"].includes(phase), "Pass baseline, rollback, or release");
const { apiUrl, publicKey, serviceKey } = localReleaseTarget(directory);
const service = localReleaseClient(apiUrl, serviceKey);
const root = process.cwd();
const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const manifestPath = resolve(directory, "synthetic-rollback-documents.json");
const baseline = phase === "baseline" ? null : JSON.parse(await readFile(manifestPath, "utf8"));
if (baseline) {
  assert.equal(revision === baseline.revision, phase === "rollback", "Use the original checkout for rollback and a different checkout for release");
}
const { users } = await result("confirm synthetic Auth accounts", service.auth.admin.listUsers({ perPage: 100 }));
assert.ok(users.every((user) => /^synthetic-mecg-rollback-.*@example\.invalid$/.test(user.email)));
if (!baseline) assert.equal(users.length, 0, "Start the baseline on an empty disposable Auth instance");

const cycle = await result("locate the open local cycle", service.from("rush_cycles").select("id").eq("status", "OPEN").single());
if (baseline) assert.equal(baseline.cycleId, cycle.id, "Exercise the same database that holds the baseline");
const pdf = syntheticPdf();
const applicationId = randomUUID();
const runId = applicationId.slice(0, 8);

async function signIn(role) {
  const email = `synthetic-mecg-rollback-${phase}-${runId}-${role}@example.invalid`;
  const password = `Synthetic-${randomUUID()}!`;
  const { user } = await result("create a synthetic account", service.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: `Synthetic ${phase} ${role}` },
  }));
  const client = localReleaseClient(apiUrl, publicKey);
  const { session } = await result("sign in to local Supabase", client.auth.signInWithPassword({ email, password }));
  const { iss, sub } = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url"));
  assert.equal(sub, user.id);
  assert.equal(new URL(iss).origin, apiUrl.origin);
  const id = await result("register the local identity", service.rpc("ensure_external_identity", {
    identity_issuer: iss, identity_subject: sub, identity_email: email, identity_display_name: `Synthetic ${phase} ${role}`,
  }));
  assert.equal(await result("resolve the authenticated identity", client.rpc("actor_id")), id);
  return { id, email, client, memberships: [] };
}

const [applicant, officer] = await Promise.all([signIn("applicant"), signIn("officer")]);
await result("grant the officer access", service.from("memberships").insert({ user_id: officer.id, cycle_id: cycle.id, role: "OWNER" }));
officer.memberships.push({ cycleId: cycle.id, role: "OWNER", active: true });
await result("open the synthetic upload window", service.from("rush_cycles").update({
  opens_at: new Date(Date.now() - 60_000).toISOString(), closes_at: new Date(Date.now() + 3_600_000).toISOString(),
}).eq("id", cycle.id));
const pnmId = randomUUID();
await result("seed a synthetic applicant", service.from("pnms").insert({
  id: pnmId, auth_user_id: applicant.id, name: "Synthetic rollback applicant", contact: applicant.email, normalized_contact: applicant.email,
}));
await result("seed a submitted application for document replacement", service.from("applications").insert({
  id: applicationId, pnm_id: pnmId, cycle_id: cycle.id, status: "SUBMITTED",
}));

let actor = applicant;
const source = (path) => pathToFileURL(resolve(root, "src", `${path}.ts`)).href;
const stubs = [
  mock.module(source("lib/auth"), { exports: { currentUser: async () => actor } }),
  mock.module(source("lib/supabase/server"), { exports: { createClient: async () => actor.client } }),
  mock.module(source("lib/supabase/admin"), { exports: { createAdminClient: () => service } }),
  mock.module(source("lib/rate-limit"), { exports: { checkRateLimitStatus: async () => "allowed", clientIp: () => "127.0.0.1" } }),
];
if (phase === "release") stubs.push(mock.module(source("lib/kernel/drain-soon"), { exports: { drainSoon: () => {} } }));

const route = (path) => import(source(`app/api/${path}/route`));
const request = (path, init) => new NextRequest(new URL(path, apiUrl), init);
const post = (path, body) => request(path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const stored = (id) => result("read document pointers", service.from("applications")
  .select("resume_storage_path,headshot_storage_path,status").eq("id", id).single());
async function requireStatus(response, status) {
  assert.equal(response.status, status, response.ok ? undefined : await response.clone().text());
}
async function verifyPhoto(handler, id) {
  const response = await handler(request(`/api/admin/applications/${id}/headshot`), { params: Promise.resolve({ id }) });
  await requireStatus(response, 200);
  assert.match(response.headers.get("cache-control"), /\bprivate\b/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), photoBytes);
}

try {
  const [start, finalize, preview, headshot, officerPhoto] = await Promise.all([
    route("apply/resume/start"), route("apply/resume/finalize"), route("apply/resume"),
    route("apply/headshot"), route("admin/applications/[id]/headshot"),
  ]);
  if (baseline) {
    actor = officer;
    const pointers = await stored(baseline.applicationId);
    assert.equal(pointers.status, "ELIGIBLE");
    assert.equal(pointers.resume_storage_path, baseline.resumePath);
    assert.equal(pointers.headshot_storage_path, baseline.photoPath);
    await verifyPhoto(officerPhoto.GET, baseline.applicationId);
    const file = await result("download the original PDF preserved by migration", service.storage.from("resumes").download(baseline.resumePath));
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), pdf);
    const catalog = await result("read the backfilled document rows", service.from("documents")
      .select("kind,object_path,state").eq("application_id", baseline.applicationId).order("kind"));
    assert.deepEqual(catalog, [
      { kind: "HEADSHOT", object_path: baseline.photoPath, state: "ATTACHED" },
      { kind: "RESUME", object_path: baseline.resumePath, state: "ATTACHED" },
    ]);
    actor = applicant;
  }

  const started = await start.POST(post("/api/apply/resume/start", { filename: "synthetic-rollback.pdf", size: pdf.byteLength }));
  await requireStatus(started, 201);
  const { documentId, uploadUrl } = await started.json();
  const url = new URL(uploadUrl);
  assert.equal(url.origin, apiUrl.origin);
  const pending = await result("read the reserved upload path", applicant.client.rpc("pending_resume_upload", { target_document_id: documentId }));
  const token = url.searchParams.get("token");
  assert.ok(token);
  await result("upload through the applicant's signed URL", applicant.client.storage.from("resumes")
    .uploadToSignedUrl(pending.path, token, pdf, { contentType: "application/pdf" }));
  const ready = await finalize.POST(post("/api/apply/resume/finalize", { documentId }));
  await requireStatus(ready, 200);
  const { path: resumePath, pageCount } = await ready.json();
  assert.equal(resumePath, pending.path);
  assert.equal(pageCount, 1);
  const resumePreview = `/api/apply/resume?${new URLSearchParams({ path: resumePath })}`;
  const viewed = await preview.GET(request(resumePreview));
  await requireStatus(viewed, 200);
  assert.deepEqual(new Uint8Array(await viewed.arrayBuffer()), pdf);
  await result("attach the verified PDF in the synthetic application", service.from("application_documents")
    .update({ application_id: applicationId, status: "ATTACHED" }).eq("id", documentId));
  await result("set the résumé pointer in the synthetic application", service.from("applications")
    .update({ resume_storage_path: resumePath }).eq("id", applicationId));

  async function uploadPhoto() {
    const body = new FormData();
    body.set("headshot", new File([photoBytes], "synthetic.webp", { type: "image/webp" }));
    await requireStatus(await headshot.POST(request("/api/apply/headshot", { method: "POST", body })), 201);
    return (await stored(applicationId)).headshot_storage_path;
  }
  const previousPhoto = await uploadPhoto();
  const photoPath = await uploadPhoto();
  assert.ok(previousPhoto && photoPath && previousPhoto !== photoPath);
  if (baseline) {
    const catalog = await result("read the new attachments and retired photo", service.from("documents").select("object_path,state")
      .eq("application_id", applicationId));
    assert.deepEqual(Object.fromEntries(catalog.map((doc) => [doc.object_path, doc.state])), {
      [previousPhoto]: "SUPERSEDED", [photoPath]: "ATTACHED", [resumePath]: "ATTACHED",
    });
  }

  actor = officer;
  await requireStatus(await preview.GET(request(resumePreview)), 404);
  await verifyPhoto(officerPhoto.GET, applicationId);
  if (phase === "release") {
    const { POST } = await route("cmd/[name]");
    await requireStatus(await POST(post("/api/cmd/application.set_status", {
      cycleId: cycle.id, applicationId, status: "ELIGIBLE",
    }), { params: Promise.resolve({ name: "application.set_status" }) }), 200);
  } else {
    const { POST } = await route("admin/rush");
    await requireStatus(await POST(post("/api/admin/rush", {
      action: "SET_APPLICATION_STATUS", cycleId: cycle.id, applicationId, status: "ELIGIBLE",
    })), 201);
  }
  assert.equal((await stored(applicationId)).status, "ELIGIBLE");
  if (!baseline) {
    await writeFile(manifestPath, JSON.stringify({
      revision, cycleId: cycle.id, applicationId, photoPath, resumePath,
    }), { flag: "wx" });
  }
  console.log(`Synthetic ${phase} passed for ${revision}. The app verified and streamed the PDF, replaced and streamed the photo, and saved the officer's eligibility move.`);
  if (baseline) console.log("The migrated catalogue still points to both baseline files, and their bytes match.");
} finally {
  for (const stub of stubs.reverse()) stub.restore();
}
