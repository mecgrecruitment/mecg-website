CREATE OR REPLACE FUNCTION rush.revoke_client_feedback_link (
  target_project_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare f rush.client_feedback%rowtype;
begin
 if not rush.engagement_is_board() then raise exception 'Board access in this cycle required' using errcode='42501'; end if;
 select * into f from rush.client_feedback where project_id=target_project_id for update;
 if not found or not rush.has_cycle_role(f.cycle_id,array['BOARD','OWNER']::rush.member_role[]) then
  raise exception 'Board access in this cycle required' using errcode='42501'; end if;
 if f.submitted_at is not null or f.token_digest is null then
  raise exception 'No open feedback link for this project' using errcode='55000'; end if;
 update rush.client_feedback set token_digest=null where project_id=f.project_id;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(rush.actor_id(),f.cycle_id,'CLIENT_FEEDBACK_LINK_REVOKED','Project',target_project_id,'{}'::jsonb);
 return rush.client_feedback_json(target_project_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."revoke_client_feedback_link"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."revoke_client_feedback_link"(text) FROM PUBLIC;
