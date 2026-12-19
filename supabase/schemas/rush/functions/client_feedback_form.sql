CREATE OR REPLACE FUNCTION rush.client_feedback_form (
  raw_token text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object('projectTitle',pr.title,'clientLabel',pr.client_label,'expiresAt',f.expires_at)
 from rush.client_feedback f join rush.projects pr on pr.id=f.project_id
 where f.token_digest=rush.client_feedback_digest(raw_token) and f.submitted_at is null and f.expires_at>now();
$function$;

GRANT EXECUTE ON FUNCTION "rush"."client_feedback_form"(text) TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."client_feedback_form"(text) FROM PUBLIC;
