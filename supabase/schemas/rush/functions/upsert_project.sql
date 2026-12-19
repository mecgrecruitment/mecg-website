CREATE OR REPLACE FUNCTION rush.upsert_project (
  project jsonb
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  project_slug text := lower(trim(coalesce(project->>'slug', '')));
  project_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not exists (
    select 1 from rush.memberships m join rush.profiles p on p.id = m.user_id
    where m.user_id = actor and m.active and p.active and m.role in ('BOARD','OWNER')
  ) then raise exception 'forbidden' using errcode = '42501'; end if;
  if project_slug !~ '^[a-z0-9][a-z0-9-]*$' or char_length(project_slug) > 80 then
    raise exception 'invalid project slug' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(project->>'title', ''))) not between 1 and 200 then
    raise exception 'invalid project title' using errcode = '22023';
  end if;

  insert into rush.projects (slug, title, client_label, industry, semester, decision, context, handoff,
                             methods, deliverables, constraints, member_work, is_public, sort_order)
  values (
    project_slug,
    trim(project->>'title'),
    coalesce(project->>'clientLabel', ''),
    coalesce(project->>'industry', ''),
    coalesce(project->>'semester', ''),
    coalesce(project->>'decision', ''),
    coalesce(project->>'context', ''),
    coalesce(project->>'handoff', ''),
    coalesce(project->'methods', '[]'::jsonb),
    coalesce(project->'deliverables', '[]'::jsonb),
    coalesce(project->'constraints', '[]'::jsonb),
    coalesce(project->'memberWork', '[]'::jsonb),
    coalesce((project->>'isPublic')::boolean, false),
    coalesce((project->>'sortOrder')::integer, 0)
  )
  on conflict (slug) do update set
    title = excluded.title,
    client_label = excluded.client_label,
    industry = excluded.industry,
    semester = excluded.semester,
    decision = excluded.decision,
    context = excluded.context,
    handoff = excluded.handoff,
    methods = excluded.methods,
    deliverables = excluded.deliverables,
    constraints = excluded.constraints,
    member_work = excluded.member_work,
    is_public = excluded.is_public,
    sort_order = excluded.sort_order,
    updated_at = now()
  returning id into project_id;

  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, 'PROJECT_SAVED', 'Project', project_id,
          jsonb_build_object('slug', project_slug, 'isPublic', coalesce((project->>'isPublic')::boolean, false)));
  return project_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."upsert_project"(jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."upsert_project"(jsonb) FROM PUBLIC;
