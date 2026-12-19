import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { localReleaseClient, localReleaseTarget, result } from "./lib/local-release-target.mjs";

const [local, previous, phase] = process.argv.slice(2);
assert.ok(["before", "after"].includes(phase));
const { apiUrl, serviceKey, publicKey } = localReleaseTarget(local);
const service = localReleaseClient(apiUrl, serviceKey);
const container = "supabase_db_mecg-authenticated-release";
assert.equal(execFileSync("docker", ["inspect", "--format", '{{index .Config.Labels "com.supabase.cli.workdir"}}', container], { encoding: "utf8" }).trim(), local);

const actorEmails = {
  owner: "synthetic-mecg-rollback-reads-owner@example.invalid",
  member: "synthetic-mecg-rollback-reads-member@example.invalid",
};
const password = "Synthetic-rollback-local-only!123";
const actors = {};
for (const [role, email] of Object.entries(actorEmails)) {
  if (phase === "before") {
    await result("create synthetic actor", service.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { display_name: `Synthetic rollback ${role}` },
    }));
  }
  const client = localReleaseClient(apiUrl, publicKey);
  const { session } = await result("sign in on the disposable project", client.auth.signInWithPassword({ email, password }));
  const claims = JSON.parse(Buffer.from(session.access_token.split(".")[1], "base64url"));
  assert.equal(new URL(claims.iss).origin, apiUrl.origin);
  if (phase === "before") {
    await result("register synthetic actor", service.rpc("ensure_external_identity", {
      identity_issuer: claims.iss, identity_subject: claims.sub, identity_email: email, identity_display_name: `Synthetic rollback ${role}`,
    }));
  }
  const id = await result("resolve actor ID", client.rpc("actor_id"));
  assert.match(id, /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/);
  actors[role] = { client, id };
}
if (phase === "before") {
  execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"], {
    input: `
      begin;
      insert into rush.rush_cycles(id,name,status) values ('synthetic-rollback-reads','Synthetic rollback reads','CLOSED');
      insert into rush.memberships(cycle_id,user_id,role) values
        ('synthetic-rollback-reads','${actors.owner.id}','OWNER'),
        ('synthetic-rollback-reads','${actors.member.id}','MEMBER');
      insert into rush.pnms(id,name,contact,normalized_contact) values
        ('rollback-reads-person','Synthetic prior-app applicant','synthetic-rollback-reads-applicant@example.invalid','synthetic-rollback-reads-applicant@example.invalid');
      insert into rush.applications(id,pnm_id,cycle_id,status) values
        ('rollback-reads-app','rollback-reads-person','synthetic-rollback-reads','SUBMITTED');
      insert into rush.decisions(id,cycle_id,application_id,outcome,reason,created_by_id,communication_preview)
      values ('rollback-reads-decision','synthetic-rollback-reads','rollback-reads-app','WAITLIST',
        'Synthetic decision reason','${actors.owner.id}','Synthetic private preview before cutover');
      insert into rush.rounds(id,cycle_id,kind,name,status,weight) values
        ('rollback-reads-round','synthetic-rollback-reads','ROLLBACK_REHEARSAL','Synthetic rollback round','FROZEN',100);
      insert into rush.rubrics(id,round_id,version,minimum_observed_criteria) values ('rollback-reads-rubric','rollback-reads-round',1,1);
      insert into rush.rubric_criteria(id,rubric_id,key,name,weight,required,position) values
        ('rollback-reads-observed','rollback-reads-rubric','observed','Observed',80,true,1),
        ('rollback-reads-context','rollback-reads-rubric','context','Context',20,false,2);
      insert into rush.evaluation_assignments(id,round_id,application_id,evaluator_id,status) values
        ('rollback-reads-owner','rollback-reads-round','rollback-reads-app','${actors.owner.id}','LOCKED'),
        ('rollback-reads-member','rollback-reads-round','rollback-reads-app','${actors.member.id}','LOCKED');
      insert into rush.round_calibration_acknowledgements(round_id,rubric_id,evaluator_id) values
        ('rollback-reads-round','rollback-reads-rubric','${actors.owner.id}'),
        ('rollback-reads-round','rollback-reads-rubric','${actors.member.id}');
      insert into rush.evaluations(id,assignment_id,evaluator_id,rubric_id,version,status,evidence,submitted_at) values
        ('rollback-reads-owner-eval','rollback-reads-owner','${actors.owner.id}','rollback-reads-rubric',1,'LOCKED','Synthetic evidence',now()),
        ('rollback-reads-member-eval','rollback-reads-member','${actors.member.id}','rollback-reads-rubric',1,'LOCKED','Synthetic member evidence',now());
      insert into rush.criterion_ratings(id,evaluation_id,criterion_id,score,note) values
        ('rollback-reads-score','rollback-reads-owner-eval','rollback-reads-observed',4,'Synthetic score'),
        ('rollback-reads-null','rollback-reads-owner-eval','rollback-reads-context',null,'Synthetic unobserved criterion'),
        ('rollback-reads-peer-score','rollback-reads-member-eval','rollback-reads-observed',3,'Synthetic peer score');
      commit;
    `, encoding: "utf8", timeout: 20_000,
  });
}

const memberPage = await readFile(resolve(previous, "src/app/member/page.tsx"), "utf8");
const dossierPage = await readFile(resolve(previous, "src/app/admin/applications/[id]/page.tsx"), "utf8");
const memberSelect = memberPage.match(/\.from\("evaluation_assignments"\)\.select\("([^"]+evaluations\(status\))"\)/)?.[1];
const dossierSelect = dossierPage.match(/\.select\("([^"]+criterion_ratings\(criterion_id,score,note\),evaluator:profiles\(display_name\)[^"]*)"\)/)?.[1];
assert.ok(memberSelect && dossierSelect, "Use the exact projections from the preceding release");

const assigned = await result("load the preceding My Work projection", actors.member.client.from("evaluation_assignments").select(memberSelect)
  .eq("evaluator_id", actors.member.id).eq("rounds.cycle_id", "synthetic-rollback-reads"));
const dossier = await result("load the preceding officer dossier projection", actors.owner.client.from("applications").select(dossierSelect)
  .eq("id", "rollback-reads-app").maybeSingle());
const sorted = (value) => Array.isArray(value)
  ? value.map(sorted).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  : value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
    : value;
assert.equal(assigned.length, 1);
assert.equal(assigned[0].rounds.status, "FROZEN");
assert.deepEqual(assigned[0].evaluations, [{ status: "LOCKED" }]);
const evaluations = dossier.evaluation_assignments.flatMap((assignment) => assignment.evaluations);
assert.equal(evaluations.length, 2);
assert.ok(evaluations.some((item) => item.evaluator?.display_name === "Synthetic rollback member" && item.criterion_ratings.some((rating) => rating.score === 3)));
assert.ok(evaluations.some((item) => item.criterion_ratings.some((rating) => rating.criterion_id === "rollback-reads-context" && rating.score === null)));
const observations = sorted({ assigned, dossier });
const snapshot = resolve(local, "synthetic-preceding-reads.json");
if (phase === "before") await writeFile(snapshot, JSON.stringify(observations), { flag: "wx" });
else assert.deepEqual(observations, JSON.parse(await readFile(snapshot, "utf8")));
console.log(`Preceding My Work and officer dossier projections ${phase}: one assigned review, two frozen evaluations, evaluator profiles, scores, and a preserved null criterion rating.`);

const legacyDecision = await result("load the preceding decision projection", actors.owner.client
  .from("decisions").select("status,communication_preview").eq("id", "rollback-reads-decision").single());
assert.equal(legacyDecision.status, "PENDING");
const preview = "Synthetic private preview before cutover";
if (phase === "before") assert.equal(legacyDecision.communication_preview, preview);
else {
  assert.equal(legacyDecision.communication_preview, null);
  const saved = await result("load migrated correspondence as its owner", actors.owner.client
    .from("decision_correspondence").select("preview").eq("decision_id", "rollback-reads-decision").single());
  assert.equal(saved.preview, preview);
  console.log("The synthetic correspondence survived the cutover and the preceding decision projection retained its status.");
}
