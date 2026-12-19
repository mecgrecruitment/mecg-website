CREATE OR REPLACE FUNCTION rush.discard_evaluation_draft (
  target_assignment_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not exists (
    select 1 from rush.evaluation_assignments a
    where a.id = target_assignment_id and a.evaluator_id = actor
  ) then raise exception 'assignment not found' using errcode = 'P0002'; end if;
  delete from rush.evaluation_drafts
  where assignment_id = target_assignment_id and evaluator_id = actor;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."discard_evaluation_draft"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."discard_evaluation_draft"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.discard_evaluation_draft(text) FROM authenticated;
