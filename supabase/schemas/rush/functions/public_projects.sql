CREATE OR REPLACE FUNCTION rush.public_projects()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce((
    select jsonb_agg(jsonb_build_object(
      'slug', p.slug,
      'title', p.title,
      'clientLabel', p.client_label,
      'industry', p.industry,
      'semester', p.semester,
      'decision', p.decision,
      'context', p.context,
      'handoff', p.handoff,
      'methods', p.methods,
      'deliverables', p.deliverables,
      'constraints', p.constraints,
      'memberWork', p.member_work
    ) order by p.sort_order, p.title)
    from rush.projects p where p.is_public
  ), '[]'::jsonb);
$function$;

GRANT EXECUTE ON FUNCTION "rush"."public_projects"() TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."public_projects"() FROM PUBLIC;
