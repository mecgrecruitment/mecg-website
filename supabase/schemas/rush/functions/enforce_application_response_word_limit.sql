CREATE OR REPLACE FUNCTION rush.enforce_application_response_word_limit()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  configured_limit integer;
begin
  select q.word_limit into configured_limit
  from rush.applications a
  join rush.application_questions q
    on q.cycle_id = a.cycle_id and q.key = new.question_key
  where a.id = new.application_id;

  new.question_word_limit := configured_limit;
  if configured_limit is not null
     and rush.response_word_count(new.response_text) > configured_limit then
    raise exception 'answer exceeds word limit for %', new.question_key using errcode = '22023';
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."enforce_application_response_word_limit"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."enforce_application_response_word_limit"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.enforce_application_response_word_limit() FROM authenticated;
