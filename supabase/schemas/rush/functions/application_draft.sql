CREATE OR REPLACE FUNCTION rush.application_draft()
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  current_cycle_id text;
  result jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select c.id into current_cycle_id
  from rush.rush_cycles c
  where c.status = 'OPEN'
    and (c.opens_at is null or c.opens_at <= now())
    and (c.closes_at is null or c.closes_at >= now())
  order by c.created_at desc
  limit 1;
  if current_cycle_id is null or not rush.application_portal_allows(actor) then return null; end if;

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
        and d.cycle_id = current_cycle_id
        and d.kind = 'RESUME'
        and d.status = 'READY'
      order by d.ready_at desc nulls last, d.created_at desc
      limit 1
    ), a.resume_storage_path, a.draft_payload->>'resumeStoragePath', '')
  ) into result
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor
    and a.cycle_id = current_cycle_id
    and a.status in ('DRAFT', 'NEEDS_INFO');
  return result;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."application_draft"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."application_draft"() FROM PUBLIC;
