CREATE OR REPLACE FUNCTION rush.set_application_questions (
  target_cycle_id text,
  questions       jsonb
)
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  entry jsonb;
  position_index integer := 0;
  written integer := 0;
  configured_limit integer;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(target_cycle_id, array['BOARD','OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from rush.rush_cycles where id = target_cycle_id) then
    raise exception 'cycle missing' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from rush.applications
    where cycle_id = target_cycle_id and status <> 'DRAFT'
  ) then
    raise exception 'applications already submitted' using errcode = '55000';
  end if;

  if jsonb_typeof(questions) <> 'array' then raise exception 'invalid questions' using errcode = '22023'; end if;
  if jsonb_array_length(questions) > 25 then raise exception 'too many questions' using errcode = '22023'; end if;

  for entry in select value from jsonb_array_elements(questions) loop
    if jsonb_typeof(entry) <> 'object' then raise exception 'invalid question' using errcode = '22023'; end if;
    if coalesce(entry->>'key','') !~ '^[a-z][a-z0-9_]*$' or char_length(entry->>'key') > 80 then
      raise exception 'invalid question key' using errcode = '22023';
    end if;
    if char_length(trim(coalesce(entry->>'prompt',''))) not between 1 and 2000 then
      raise exception 'invalid question prompt' using errcode = '22023';
    end if;
    if coalesce(entry->>'inputType','long_text') not in ('short_text','long_text','url','select') then
      raise exception 'invalid question type' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(entry->'options','[]'::jsonb)) <> 'array' then
      raise exception 'invalid question options' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_array_length(coalesce(entry->'options','[]'::jsonb)) > 50
       or exists (
         select 1 from pg_catalog.jsonb_array_elements(coalesce(entry->'options','[]'::jsonb)) option(value)
         where pg_catalog.jsonb_typeof(option.value) <> 'string'
            or pg_catalog.char_length(pg_catalog.btrim(option.value #>> '{}')) not between 1 and 200
       ) then
      raise exception 'invalid question options' using errcode = '22023';
    end if;
    if (
      select pg_catalog.count(*)
      from pg_catalog.jsonb_array_elements_text(coalesce(entry->'options','[]'::jsonb)) option(value)
    ) <> (
      select pg_catalog.count(distinct pg_catalog.btrim(option.value))
      from pg_catalog.jsonb_array_elements_text(coalesce(entry->'options','[]'::jsonb)) option(value)
    ) then
      raise exception 'duplicate question options' using errcode = '23505';
    end if;
    if coalesce(entry->>'inputType','long_text') = 'select'
       and pg_catalog.jsonb_array_length(coalesce(entry->'options','[]'::jsonb)) = 0 then
      raise exception 'select question needs options' using errcode = '22023';
    end if;
    if entry ? 'maxWords' and jsonb_typeof(entry->'maxWords') <> 'null' then
      if jsonb_typeof(entry->'maxWords') <> 'number' or (entry->>'maxWords') !~ '^[0-9]+$' then
        raise exception 'invalid question word limit' using errcode = '22023';
      end if;
      configured_limit := (entry->>'maxWords')::integer;
      if configured_limit not between 1 and 2000 then
        raise exception 'invalid question word limit' using errcode = '22023';
      end if;
    end if;
  end loop;

  if (select count(distinct elem->>'key') from jsonb_array_elements(questions) elem)
     <> jsonb_array_length(questions) then
    raise exception 'duplicate question key' using errcode = '23505';
  end if;

  delete from rush.application_questions where cycle_id = target_cycle_id;
  for entry in select value from jsonb_array_elements(questions) loop
    configured_limit := case
      when entry ? 'maxWords' and jsonb_typeof(entry->'maxWords') <> 'null'
        then (entry->>'maxWords')::integer
      else null
    end;
    insert into rush.application_questions
      (cycle_id, key, prompt, input_type, required, sort_order, options, word_limit)
    values (
      target_cycle_id,
      entry->>'key',
      trim(entry->>'prompt'),
      coalesce(entry->>'inputType','long_text'),
      coalesce((entry->>'required')::boolean, true),
      position_index,
      coalesce(entry->'options','[]'::jsonb),
      configured_limit
    );
    position_index := position_index + 1;
    written := written + 1;
  end loop;

  -- Question edits are allowed while applicants have drafts. Retain answers
  -- whose keys still exist and discard only answers to removed questions.
  update rush.applications a
  set draft_payload = pg_catalog.jsonb_set(
    a.draft_payload,
    '{answers}',
    coalesce((
      select pg_catalog.jsonb_object_agg(answer.key, answer.value)
      from pg_catalog.jsonb_each(
        case when pg_catalog.jsonb_typeof(a.draft_payload->'answers') = 'object'
          then a.draft_payload->'answers' else '{}'::jsonb end
      ) answer
      where exists (
        select 1 from rush.application_questions q
        where q.cycle_id = target_cycle_id and q.key = answer.key
      )
    ), '{}'::jsonb),
    true
  )
  where a.cycle_id = target_cycle_id and a.status = 'DRAFT' and a.draft_payload is not null;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle_id, 'APPLICATION_QUESTIONS_SET', 'RushCycle', target_cycle_id,
          jsonb_build_object('count', written));
  return written;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_application_questions"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_application_questions"(text, jsonb) FROM PUBLIC;
