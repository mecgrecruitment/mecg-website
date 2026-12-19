// Synthetic data only. The release runner supplies a guarded local project.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { backupRush } from "../backup-rush.mjs";
import { result } from "./local-release-target.mjs";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function verifyLocalBackup({ service, outsider, directory, cycleId, applicationId, expectedLockedEvaluations, attachments }) {
  const root = await mkdtemp(join(resolve(directory), "synthetic-backup-"));
  try {
    const manifest = await backupRush({ db: service, root, cycleId, log: () => {} });
    assert.equal(manifest.cycle_id, cycleId);
    assert.deepEqual(manifest.unavailableTables, []);
    assert.deepEqual(manifest.failures, []);
    assert.equal(manifest.files.length, Object.keys(attachments).length);

    const sums = (await readFile(join(manifest.outDir, "SHA256SUMS"), "utf8")).trimEnd().split("\n");
    assert.deepEqual(sums.sort(), manifest.files.map((file) => `${file.sha256}  ${file.file}`).sort());

    const readRows = async (table) => JSON.parse(await readFile(join(manifest.outDir, `${table}.json`), "utf8"));
    const [applications, assessments, enrollments, documents] = await Promise.all(
      ["applications", "assessments", "stage_enrollments", "documents"].map(readRows),
    );
    assert.deepEqual(applications.map((row) => row.id), [applicationId]);
    assert.equal(assessments.filter((row) => row.application_id === applicationId && row.source === "evaluation" && row.status === "LOCKED").length, expectedLockedEvaluations);
    const takeHome = documents.find((row) => row.kind === "TAKE_HOME" && row.state === "ATTACHED");
    assert.ok(enrollments.some((row) => row.source_id === takeHome?.stage_enrollment_id && row.application_id === applicationId));

    const restoreBucket = "synthetic-release-restore";
    await result("create a separate private restore bucket", service.storage.createBucket(restoreBucket, { public: false }));
    const restored = service.storage.from(restoreBucket);
    for (const file of manifest.files) {
      const original = attachments[file.kind];
      assert.ok(original, "The backup listed an unexpected attachment");
      assert.equal(file.application_id, applicationId);
      assert.equal(file.path, original.path);
      const bytes = await readFile(join(manifest.outDir, file.file));
      assert.deepEqual(bytes, Buffer.from(original.bytes));
      assert.equal(file.bytes, bytes.length);
      assert.equal(file.sha256, digest(bytes));
      const restoredPath = `${file.bucket}/${file.path}`;
      await result("restore the synthetic file", restored.upload(restoredPath, bytes));
      const download = await result("download the restored synthetic file", restored.download(restoredPath));
      assert.equal(digest(new Uint8Array(await download.arrayBuffer())), file.sha256);
      assert.ok((await outsider.client.storage.from(restoreBucket).download(restoredPath)).error, "An unrelated actor could read a restored object");
    }
    console.log(`The archived cycle backup retained ${expectedLockedEvaluations} locked round evaluations and its take-home enrollment. All three attachments were restored to a separate private local bucket and matched their checksums.`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
