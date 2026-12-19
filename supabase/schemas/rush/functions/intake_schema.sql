CREATE OR REPLACE FUNCTION rush.intake_schema()
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
  draft jsonb;
  needs_info boolean;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into cycle_row from rush.rush_cycles
  where status = 'OPEN' and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at >= now())
  order by created_at desc limit 1;

  if cycle_row.id is null or not rush.application_portal_allows(actor) then
    return jsonb_build_object('open', false, 'cycleId', null, 'cycleName', null, 'questions', '[]'::jsonb, 'draft', null, 'needsInfo', false);
  end if;

  select coalesce(a.draft_payload, jsonb_build_object(
    'name', p.name,
    'preferredName', coalesce(p.preferred_name, ''),
    'phone', coalesce(p.phone, ''),
    'classYear', coalesce(p.class_year::text, ''),
    'major', coalesce(p.major, ''),
    'college', coalesce(p.college::text, ''),
    'uniqname', coalesce(p.uniqname, ''),
    'gradTerm', coalesce(p.grad_term, ''),
    'accessibilityNotes', coalesce(p.accessibility_notes, ''),
    'linkedinUrl', coalesce(p.linkedin_url, ''),
    'answers', coalesce((
      select jsonb_object_agg(r.question_key, r.response_text)
      from rush.application_responses r
      join rush.application_questions q
        on q.cycle_id = a.cycle_id and q.key = r.question_key
      where r.application_id = a.id
    ), '{}'::jsonb),
    'resumeStoragePath', coalesce(a.resume_storage_path, ''),
    'currentStep', 'details'
  )) || jsonb_build_object(
    'answers', coalesce((
      select jsonb_object_agg(candidate.key, candidate.value)
      from jsonb_each(coalesce(a.draft_payload->'answers', (
        select coalesce(jsonb_object_agg(r.question_key, r.response_text), '{}'::jsonb)
        from rush.application_responses r
        where r.application_id = a.id
      ))) candidate
      join rush.application_questions q
        on q.cycle_id = a.cycle_id and q.key = candidate.key
    ), '{}'::jsonb),
    'revision', a.draft_revision,
    'resumeStoragePath', coalesce((
      select d.object_path
      from rush.application_documents d
      where d.owner_user_id = actor
        and d.cycle_id = cycle_row.id
        and d.kind = 'RESUME'
        and d.status = 'READY'
      order by d.ready_at desc nulls last, d.created_at desc
      limit 1
    ), a.resume_storage_path, a.draft_payload->>'resumeStoragePath', '')
  ), (a.status = 'NEEDS_INFO')
  into draft, needs_info
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor and a.cycle_id = cycle_row.id and a.status in ('DRAFT', 'NEEDS_INFO');

  return jsonb_build_object(
    'open', true,
    'cycleId', cycle_row.id,
    'cycleName', cycle_row.name,
    'draft', draft,
    'needsInfo', coalesce(needs_info, false),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', q.key,
        'prompt', q.prompt,
        'inputType', q.input_type,
        'required', q.required,
        'sortOrder', q.sort_order,
        'options', q.options,
        'maxWords', q.word_limit
      ) order by q.sort_order)
      from rush.application_questions q where q.cycle_id = cycle_row.id
    ), '[]'::jsonb)
  );
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."intake_schema"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."intake_schema"() FROM PUBLIC;
