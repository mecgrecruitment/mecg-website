CREATE OR REPLACE FUNCTION rush.act_on_budget_request (
  target_id         uuid,
  expected_revision integer,
  action            text,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  return rush.budget_apply_act(null, 'legacy.act_on_budget_request', target_id, expected_revision, action, payload);
exception
  when sqlstate '40001' then
    raise exception 'This request changed since you opened it. Reload before saving.' using errcode = '55000';
  when sqlstate 'P0001' then
    raise exception '%', sqlerrm using errcode = '55000';
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."act_on_budget_request"(uuid, integer, text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."act_on_budget_request"(uuid, integer, text, jsonb) FROM PUBLIC;
