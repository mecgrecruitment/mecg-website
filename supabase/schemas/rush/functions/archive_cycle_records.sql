CREATE OR REPLACE FUNCTION rush.archive_cycle_records (
  c text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  current_status text;
  result jsonb;
begin
  perform rush.authz_require('MANAGE_CYCLE', 'cycle', c);
  select status::text into current_status from rush.rush_cycles where id = c for update;
  if current_status is null then
    raise exception 'Cycle not found' using errcode = 'P0002';
  end if;
  if current_status = 'ARCHIVED' then
    return jsonb_build_object('status', 'ARCHIVED', 'changed', false);
  end if;
  result := rush.transition_cycle(gen_random_uuid(), c, 'ARCHIVED', current_status, null);
  return jsonb_build_object('status', 'ARCHIVED', 'changed', (result->>'changed')::boolean);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."archive_cycle_records"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."archive_cycle_records"(text) FROM PUBLIC;
