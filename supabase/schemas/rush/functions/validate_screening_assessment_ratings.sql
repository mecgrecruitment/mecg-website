CREATE OR REPLACE FUNCTION rush.validate_screening_assessment_ratings()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  previous_ratings jsonb := case when tg_op = 'UPDATE' then old.ratings else '[]'::jsonb end;
  rating record;
begin
  if (select count(distinct entry->>'criterionId') from jsonb_array_elements(new.ratings) entry)
       <> jsonb_array_length(new.ratings) then
    raise exception 'screening criterion ratings must be unique' using errcode = '23505';
  end if;

  -- The old extreme-score constraint was NOT VALID. Preserve unchanged
  -- historical ratings and enforce the same rule for any new rating.
  for rating in
    select entry."criterionId" as criterion_id, entry.score, entry.note
    from jsonb_to_recordset(new.ratings) entry("criterionId" text, score integer, note text)
    where not previous_ratings @> jsonb_build_array(
      jsonb_build_object('criterionId', entry."criterionId", 'score', entry.score, 'note', entry.note)
    )
    order by entry."criterionId"
  loop
    if rating.score is null then
      raise exception 'screening rating requires a score' using errcode = '23502';
    end if;
    if rating.score not between 1 and 5 or char_length(rating.note) > 2000 then
      raise exception 'invalid screening rating' using errcode = '23514';
    end if;
    if rating.score in (1, 5) and nullif(trim(coalesce(rating.note, '')), '') is null then
      raise exception 'screening ratings of 1 or 5 require a note'
        using errcode = '23514', constraint = 'screening_ratings_extreme_score_note_check';
    end if;
    perform 1 from rush.rubric_criteria where id = rating.criterion_id for key share;
    if not found then
      raise exception 'screening rating criterion does not exist' using errcode = '23503';
    end if;
  end loop;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."validate_screening_assessment_ratings"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."validate_screening_assessment_ratings"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.validate_screening_assessment_ratings() FROM authenticated;

REVOKE ALL ON FUNCTION rush.validate_screening_assessment_ratings() FROM service_role;
