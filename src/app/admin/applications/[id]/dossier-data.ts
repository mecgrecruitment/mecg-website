import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { applicantCode } from "@/lib/applicant-code";
import { isMissingSchemaObject } from "@/lib/schema-availability";
import { reportWorkspaceReadError } from "@/lib/workspace-read";

type Client = Awaited<ReturnType<typeof createClient>>;
type Audience = "operator" | "committee" | "panel";

// Call only after confirming a cycle role and checking recusal. In the blind
// panel projection, explicitly copy the permitted fields even if a transport
// returns more than we requested.
export async function loadDossierProfile(client: Client, cycleId: string, id: string, audience: Audience) {
  if (audience === "panel") {
    const result = await client.from("applications")
      .select("id,status,cycle_id,pnm_id,pnms!inner(class_year,major)")
      .eq("cycle_id", cycleId).eq("id", id).maybeSingle();
    if (result.error) throw result.error;
    const row = result.data;
    if (!row || row.id !== id || row.cycle_id !== cycleId) return null;
    return {
      id, status: row.status, cycle_id: cycleId, pnm_id: row.pnm_id,
      resume_storage_path: null, headshot_storage_path: null,
      pnms: {
        name: applicantCode(id), class_year: row.pnms.class_year, major: row.pnms.major,
        contact: "", preferred_name: null, phone: null, linkedin_url: null, accessibility_notes: null,
      },
    };
  }

  const [profile, photo] = await Promise.all([
    client.from("applications")
      .select("id,status,cycle_id,pnm_id,resume_storage_path,pnms!inner(name,contact,preferred_name,phone,class_year,major,linkedin_url,accessibility_notes)")
      .eq("cycle_id", cycleId).eq("id", id).maybeSingle(),
    // Older schemas may not yet have a headshot column.
    audience === "operator" ? client.from("applications").select("headshot_storage_path")
      .eq("cycle_id", cycleId).eq("id", id).maybeSingle() : null,
  ]);
  if (profile.error) throw profile.error;
  if (!profile.data || profile.data.id !== id || profile.data.cycle_id !== cycleId) return null;
  if (photo?.error && !isMissingSchemaObject(photo.error)) reportWorkspaceReadError(photo.error, cycleId, "dossier_photo");
  return { ...profile.data, headshot_storage_path: photo?.data?.headshot_storage_path ?? null };
}

export async function loadDossierEvaluations(client: Client, cycleId: string, id: string, blind: boolean) {
  // Independent evaluator IDs are needed for aggregation, display names are not.
  if (blind) {
    return client.from("applications")
      .select("id,evaluation_assignments(id,round_id,evaluator_id,evaluations(id,status,rubric_id,version,voided_at,submitted_at,criterion_ratings(criterion_id,score,note)))")
      .eq("cycle_id", cycleId).eq("id", id).maybeSingle();
  }
  return client.from("applications")
    .select("id,evaluation_assignments(id,round_id,evaluator_id,evaluations(id,status,rubric_id,version,voided_at,submitted_at,criterion_ratings(criterion_id,score,note),evaluator:profiles(display_name)))")
    .eq("cycle_id", cycleId).eq("id", id).maybeSingle();
}
