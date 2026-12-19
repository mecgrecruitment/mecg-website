CREATE OR REPLACE FUNCTION rush.set_rubric_criteria (
  target_round_id text,
  criteria        jsonb
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  v_cycle_id text;
  v_round_status rush.round_status;
  latest_rubric_id text;
  latest_version integer;
  target_rubric_id text;
  entry jsonb;
  position_index integer := 0;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select r.cycle_id, r.status into v_cycle_id, v_round_status
  from rush.rounds r where r.id = target_round_id;
  if v_cycle_id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(v_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_round_status not in ('DRAFT', 'PUBLISHED') then
    raise exception 'round is already under way' using errcode = '55000';
  end if;

  if jsonb_typeof(criteria) <> 'array' then raise exception 'invalid criteria' using errcode = '22023'; end if;
  if jsonb_array_length(criteria) < 1 then raise exception 'a rubric needs at least one criterion' using errcode = '22023'; end if;
  if jsonb_array_length(criteria) > 20 then raise exception 'too many criteria' using errcode = '22023'; end if;

  for entry in select value from jsonb_array_elements(criteria) loop
    if jsonb_typeof(entry) <> 'object' then raise exception 'invalid criterion' using errcode = '22023'; end if;
    if coalesce(entry->>'key','') !~ '^[a-z][a-z0-9_]*$' or char_length(entry->>'key') > 80 then
      raise exception 'invalid criterion key' using errcode = '22023';
    end if;
    if char_length(trim(coalesce(entry->>'name',''))) not between 1 and 120 then
      raise exception 'invalid criterion name' using errcode = '22023';
    end if;
    if char_length(coalesce(entry->>'description','')) > 2000 then
      raise exception 'invalid criterion description' using errcode = '22023';
    end if;
    if coalesce((entry->>'weight')::integer, 0) not between 1 and 100 then
      raise exception 'invalid criterion weight' using errcode = '22023';
    end if;
  end loop;

  if (select count(distinct elem->>'key') from jsonb_array_elements(criteria) elem)
     <> jsonb_array_length(criteria) then
    raise exception 'duplicate criterion key' using errcode = '23505';
  end if;

  select b.id, b.version into latest_rubric_id, latest_version
  from rush.rubrics b where b.round_id = target_round_id order by b.version desc limit 1;

  if latest_rubric_id is null then
    insert into rush.rubrics (round_id, version, minimum_observed_criteria)
    values (target_round_id, 1, least(3, jsonb_array_length(criteria)))
    returning id into target_rubric_id;
  elsif exists (select 1 from rush.evaluations e where e.rubric_id = latest_rubric_id) then
    insert into rush.rubrics (round_id, version, minimum_observed_criteria)
    values (target_round_id, latest_version + 1, least(3, jsonb_array_length(criteria)))
    returning id into target_rubric_id;
  else
    target_rubric_id := latest_rubric_id;
    update rush.rubrics
    set minimum_observed_criteria = least(3, jsonb_array_length(criteria))
    where id = target_rubric_id;
    delete from rush.rubric_criteria where rubric_id = target_rubric_id;
  end if;

  for entry in select value from jsonb_array_elements(criteria) loop
    insert into rush.rubric_criteria (rubric_id, key, name, description, weight, required, position)
    values (
      target_rubric_id,
      entry->>'key',
      trim(entry->>'name'),
      coalesce(entry->>'description', ''),
      (entry->>'weight')::integer,
      coalesce((entry->>'required')::boolean, false),
      position_index
    );
    position_index := position_index + 1;
  end loop;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, v_cycle_id, 'RUBRIC_CRITERIA_SET', 'Rubric', target_rubric_id,
          jsonb_build_object('roundId', target_round_id, 'count', position_index));
  return target_rubric_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_rubric_criteria"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_rubric_criteria"(text, jsonb) FROM PUBLIC;
