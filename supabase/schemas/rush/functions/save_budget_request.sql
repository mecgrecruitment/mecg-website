CREATE OR REPLACE FUNCTION rush.save_budget_request (
  target_id         uuid,
  expected_revision integer,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return rush.budget_apply_save(null, 'legacy.save_budget_request', target_id, expected_revision, payload);
exception
  when sqlstate '40001' then
    raise exception 'This request changed since you opened it. Reload before saving.' using errcode = '55000';
  when sqlstate 'P0001' then
    raise exception '%', sqlerrm using errcode = '55000';
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_budget_request"(uuid, integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_budget_request"(uuid, integer, jsonb) FROM PUBLIC;
