CREATE OR REPLACE FUNCTION rush.clone_cycle (
  source_cycle_id text,
  cycle_name      text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  new_cycle_id text;
  round_row record;
  new_round_id text;
  source_rubric_id text;
  source_minimum_observed integer;
  new_rubric_id text;
  rounds_copied integer := 0;
  questions_copied integer := 0;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if char_length(trim(cycle_name)) not between 1 and 120 then
    raise exception 'invalid cycle name' using errcode = '22023';
  end if;
  if exists (select 1 from rush.rush_cycles where lower(name) = lower(trim(cycle_name))) then
    raise exception 'cycle exists' using errcode = '23505';
  end if;
  if not exists (select 1 from rush.rush_cycles where id = source_cycle_id) then
    raise exception 'source cycle missing' using errcode = 'P0002';
  end if;
  if not exists (
    select 1
    from rush.memberships m
    join rush.profiles p on p.id = m.user_id
    where m.user_id = actor and m.active and m.role = 'OWNER' and p.active
  ) then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into rush.rush_cycles (name) values (trim(cycle_name)) returning id into new_cycle_id;
  insert into rush.memberships (user_id, cycle_id, role)
  select m.user_id, new_cycle_id, m.role
  from rush.memberships m
  join rush.profiles p on p.id = m.user_id
  where m.cycle_id = source_cycle_id and m.active and p.active;
  if not exists (
    select 1 from rush.memberships
    where cycle_id = new_cycle_id and user_id = actor and role = 'OWNER'
  ) then
    insert into rush.memberships (user_id, cycle_id, role) values (actor, new_cycle_id, 'OWNER');
  end if;

  for round_row in
    select r.id, r.kind, r.name, r.weight
    from rush.rounds r where r.cycle_id = source_cycle_id order by r.name
  loop
    insert into rush.rounds (cycle_id, kind, name, weight)
    values (new_cycle_id, round_row.kind, round_row.name, round_row.weight)
    returning id into new_round_id;
    rounds_copied := rounds_copied + 1;

    select b.id, b.minimum_observed_criteria
    into source_rubric_id, source_minimum_observed
    from rush.rubrics b where b.round_id = round_row.id order by b.version desc limit 1;
    if source_rubric_id is not null then
      insert into rush.rubrics (round_id, version, minimum_observed_criteria)
      values (new_round_id, 1, source_minimum_observed)
      returning id into new_rubric_id;
      insert into rush.rubric_criteria (rubric_id, key, name, description, weight, required, position)
      select new_rubric_id, c.key, c.name, c.description, c.weight, c.required, c.position
      from rush.rubric_criteria c where c.rubric_id = source_rubric_id;
    end if;
  end loop;

  insert into rush.application_questions
    (cycle_id, key, prompt, input_type, required, sort_order, options, word_limit)
  select new_cycle_id, q.key, q.prompt, q.input_type, q.required, q.sort_order, q.options, q.word_limit
  from rush.application_questions q where q.cycle_id = source_cycle_id;
  get diagnostics questions_copied = row_count;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, new_cycle_id, 'CYCLE_CLONED', 'RushCycle', new_cycle_id,
          jsonb_build_object('sourceCycleId', source_cycle_id, 'rounds', rounds_copied, 'questions', questions_copied));
  return new_cycle_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."clone_cycle"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."clone_cycle"(text, text) FROM PUBLIC;
