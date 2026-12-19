CREATE OR REPLACE FUNCTION rush.cycle_application_questions (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case
    when not rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then '[]'::jsonb
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', q.key,
        'prompt', q.prompt,
        'inputType', q.input_type,
        'required', q.required,
        'options', q.options,
        'maxWords', q.word_limit
      ) order by q.sort_order)
      from rush.application_questions q
      where q.cycle_id = target_cycle_id
    ), '[]'::jsonb)
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_application_questions"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_application_questions"(text) FROM PUBLIC;
