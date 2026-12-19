CREATE OR REPLACE FUNCTION rush.merge_interview_ratings (
  target_evaluation_id text,
  incoming_ratings     jsonb,
  replace_notes        boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  update rush.assessments a
  set ratings = (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', coalesce(saved.id, gen_random_uuid()::text),
      'criterionId', coalesce(saved."criterionId", incoming."criterionId"),
      'score', case when incoming."criterionId" is not null then incoming.score else saved.score end,
      'note', case when replace_notes and incoming."criterionId" is not null then incoming.note else saved.note end
    ) order by coalesce(saved."criterionId", incoming."criterionId")), '[]'::jsonb)
    from jsonb_to_recordset(a.ratings) saved(id text, "criterionId" text, score integer, note text)
    full join jsonb_to_recordset(incoming_ratings) incoming("criterionId" text, score integer, note text)
      on saved."criterionId" = incoming."criterionId"
  )
  where a.source = 'evaluation' and a.source_id = target_evaluation_id;
  if not found then
    raise exception 'rating evaluation does not exist' using errcode = '23503';
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."merge_interview_ratings"(text, jsonb, boolean) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."merge_interview_ratings"(text, jsonb, boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.merge_interview_ratings(text, jsonb, boolean) FROM authenticated;

REVOKE ALL ON FUNCTION rush.merge_interview_ratings(text, jsonb, boolean) FROM service_role;
