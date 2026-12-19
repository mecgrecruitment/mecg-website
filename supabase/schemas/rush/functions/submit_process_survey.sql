CREATE OR REPLACE FUNCTION rush.submit_process_survey (
  target_application_id text,
  score                 integer,
  survey_note           text    DEFAULT NULL::text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); app_row rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  if score is null or score not between 1 and 5 or (survey_note is not null and char_length(survey_note)>2000) then raise exception 'invalid survey' using errcode='22023'; end if;
  select a.* into app_row from rush.applications a where a.id=target_application_id for update;
  if app_row.id is null then raise exception 'application required' using errcode='P0002'; end if;
  if not exists (select 1 from rush.pnms p where p.id=app_row.pnm_id and p.auth_user_id=actor) then raise exception 'forbidden' using errcode='42501'; end if;
  if not exists (select 1 from rush.decisions d where d.application_id=app_row.id and d.status='RELEASED') then raise exception 'released decision required' using errcode='42501'; end if;
  if app_row.process_survey_submitted_at is not null then raise exception 'survey already submitted' using errcode='55000'; end if;
  insert into rush.process_surveys (cycle_id,rating,note) values (app_row.cycle_id,score,nullif(trim(survey_note),''));
  update rush.applications a set process_survey_submitted_at=now() where a.id=app_row.id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_process_survey"(text, integer, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_process_survey"(text, integer, text) FROM PUBLIC;
