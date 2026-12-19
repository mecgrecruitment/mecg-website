CREATE OR REPLACE FUNCTION rush.write_interview_rating_compatibility()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  previous_evaluation text := case when tg_op <> 'INSERT' then old.evaluation_id end;
  next_evaluation text := case when tg_op <> 'DELETE' then new.evaluation_id end;
begin
  perform 1 from rush.assessments where source = 'evaluation'
    and source_id in (previous_evaluation, next_evaluation) order by source_id for update;

  if tg_op <> 'INSERT' then
    update rush.assessments a set ratings = coalesce((
      select jsonb_agg(entry order by entry->>'criterionId') from jsonb_array_elements(a.ratings) entry
      where entry->>'id' <> old.id
    ), '[]'::jsonb)
    where source = 'evaluation' and source_id = previous_evaluation
      and ratings @> jsonb_build_array(jsonb_build_object(
        'id', old.id, 'criterionId', old.criterion_id, 'score', old.score, 'note', old.note
      ));
    if not found then
      raise exception 'interview rating changed concurrently' using errcode = '40001';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    update rush.assessments a set ratings = (
      select jsonb_agg(entry order by entry->>'criterionId')
      from jsonb_array_elements(a.ratings || jsonb_build_array(jsonb_build_object(
        'id', new.id, 'criterionId', new.criterion_id, 'score', new.score, 'note', new.note
      ))) entry
    )
    where source = 'evaluation' and source_id = next_evaluation;
    if not found then
      raise exception 'rating evaluation does not exist' using errcode = '23503';
    end if;
    return new;
  end if;
  return old;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."write_interview_rating_compatibility"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."write_interview_rating_compatibility"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.write_interview_rating_compatibility() FROM authenticated;

REVOKE ALL ON FUNCTION rush.write_interview_rating_compatibility() FROM service_role;
