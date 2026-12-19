CREATE OR REPLACE FUNCTION rush.transition_enforce (
  p_blockers        jsonb,
  p_override_reason text,
  p_cycle           text,
  p_what            text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_blocking jsonb := coalesce((select jsonb_agg(b) from jsonb_array_elements(p_blockers) b where b->>'severity' = 'blocker'), '[]'::jsonb);
  v_hard integer := (select count(*) from jsonb_array_elements(v_blocking) b where (b->>'overridable')::boolean is not true);
  v_reason text := nullif(btrim(coalesce(p_override_reason, '')), '');
begin
  if jsonb_array_length(v_blocking) = 0 then
    return '[]'::jsonb;
  end if;
  if v_hard > 0 then
    raise exception 'Cannot %: resolve the blockers first.', p_what using errcode = 'P0001',
      detail = jsonb_build_object('blockers', p_blockers, 'canOverride', false)::text;
  end if;
  if v_reason is null then
    raise exception 'Cannot %: resolve the blockers, or continue anyway with a reason.', p_what using errcode = 'P0001',
      detail = jsonb_build_object('blockers', p_blockers, 'canOverride', rush.transition_override_allowed(p_cycle))::text;
  end if;
  if not rush.transition_override_allowed(p_cycle) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 10 and 500 then
    raise exception 'Give a reason of 10 to 500 characters.' using errcode = '22023';
  end if;
  return (select jsonb_agg(b->'code') from jsonb_array_elements(v_blocking) b);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_enforce"(jsonb, text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."transition_enforce"(jsonb, text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.transition_enforce(jsonb, text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.transition_enforce(jsonb, text, text, text) FROM service_role;
