CREATE OR REPLACE FUNCTION rush.cycle_rubrics (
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
        'roundId', r.id,
        'roundName', r.name,
        'roundStatus', r.status,
        'rubricVersion', b.version,
        'minimumObservedCriteria', b.minimum_observed_criteria,
        'criteria', coalesce((
          select jsonb_agg(jsonb_build_object(
            'key', c.key,
            'name', c.name,
            'description', c.description,
            'weight', c.weight,
            'required', c.required
          ) order by c.position)
          from rush.rubric_criteria c where c.rubric_id = b.id
        ), '[]'::jsonb)
      ) order by r.name)
      from rush.rounds r
      left join lateral (
        select b2.id, b2.version, b2.minimum_observed_criteria from rush.rubrics b2
        where b2.round_id = r.id order by b2.version desc limit 1
      ) b on true
      where r.cycle_id = target_cycle_id
    ), '[]'::jsonb)
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_rubrics"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_rubrics"(text) FROM PUBLIC;
