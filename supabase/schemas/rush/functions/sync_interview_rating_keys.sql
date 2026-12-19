CREATE OR REPLACE FUNCTION rush.sync_interview_rating_keys()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if exists (
    select 1 from jsonb_to_recordset(new.ratings) r(score integer, note text)
    where r.score not between 1 and 5 or char_length(r.note) > 4000
  ) then
    raise exception 'invalid interview criterion rating' using errcode = '23514';
  end if;

  delete from rush.interview_rating_keys where assessment_id = new.source_id;
  insert into rush.interview_rating_keys (id, assessment_id, criterion_id)
  select r.id, new.source_id, r."criterionId"
  from jsonb_to_recordset(new.ratings) r(id text, "criterionId" text)
  order by r.id;
  return null;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."sync_interview_rating_keys"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."sync_interview_rating_keys"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.sync_interview_rating_keys() FROM authenticated;

REVOKE ALL ON FUNCTION rush.sync_interview_rating_keys() FROM service_role;
