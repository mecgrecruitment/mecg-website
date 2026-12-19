CREATE OR REPLACE FUNCTION rush.engagement_lock (
  target_project_id text,
  expected_revision integer
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare current_revision integer;
begin
 if expected_revision is null or expected_revision<0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if not exists(select 1 from rush.projects where id=target_project_id) then raise exception 'Project unavailable' using errcode='42501'; end if;
 insert into rush.project_delivery(project_id) values(target_project_id) on conflict do nothing;
 select revision into current_revision from rush.project_delivery where project_id=target_project_id for update;
 if current_revision<>expected_revision then
  raise exception 'Delivery record changed. Reload before saving.' using errcode='55000'; end if;
 return current_revision;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."engagement_lock"(text, integer) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."engagement_lock"(text, integer) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.engagement_lock(text, integer) FROM authenticated;
