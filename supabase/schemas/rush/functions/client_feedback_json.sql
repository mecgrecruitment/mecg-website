CREATE OR REPLACE FUNCTION rush.client_feedback_json (
  target_project_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'projectId',f.project_id,'cycleId',f.cycle_id,
  'leadName',(select p.display_name from rush.profiles p where p.id=f.lead_id),
  'state',case when f.submitted_at is not null then 'RECEIVED' when f.token_digest is null then 'REVOKED'
   when f.expires_at<=now() then 'EXPIRED' else 'ACTIVE' end,
  'requestedAt',f.requested_at,'expiresAt',f.expires_at,'submittedAt',f.submitted_at,
  'satisfaction',f.satisfaction,'wouldRehire',f.would_rehire,'quote',f.quote,'attribution',f.attribution,
  'quotePermission',f.quote_permission,'logoPermission',f.logo_permission,'permissionScope',f.permission_scope,
  'evidenceCreated',f.evidence_record_id is not null)
 from rush.client_feedback f where f.project_id=target_project_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."client_feedback_json"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."client_feedback_json"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.client_feedback_json(text) FROM authenticated;
