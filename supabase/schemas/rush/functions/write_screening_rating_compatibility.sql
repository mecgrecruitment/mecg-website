CREATE OR REPLACE FUNCTION rush.write_screening_rating_compatibility()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  previous_review text := case when tg_op <> 'INSERT' then old.review_id end;
  next_review text := case when tg_op <> 'DELETE' then new.review_id end;
begin
  perform 1 from rush.assessments where source = 'screening_review'
    and source_id in (previous_review, next_review) order by source_id for update;

  if tg_op <> 'INSERT' then
    update rush.assessments a set ratings = coalesce((
      select jsonb_agg(entry order by entry->>'criterionId') from jsonb_array_elements(a.ratings) entry
      where entry->>'criterionId' <> old.criterion_id
    ), '[]'::jsonb)
    where source = 'screening_review' and source_id = previous_review
      and ratings @> jsonb_build_array(jsonb_build_object('criterionId', old.criterion_id, 'score', old.score, 'note', old.note));
    if not found then
      raise exception 'screening rating changed concurrently' using errcode = '40001';
    end if;
  end if;

  if tg_op <> 'DELETE' then
    update rush.assessments a set ratings = (
      select jsonb_agg(entry order by entry->>'criterionId')
      from jsonb_array_elements(a.ratings || jsonb_build_array(
        jsonb_build_object('criterionId', new.criterion_id, 'score', new.score, 'note', new.note)
      )) entry
    )
    where source = 'screening_review' and source_id = next_review;
    if not found then
      raise exception 'screening rating review does not exist' using errcode = '23503';
    end if;
    return new;
  end if;
  return old;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."write_screening_rating_compatibility"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."write_screening_rating_compatibility"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.write_screening_rating_compatibility() FROM authenticated;

REVOKE ALL ON FUNCTION rush.write_screening_rating_compatibility() FROM service_role;
