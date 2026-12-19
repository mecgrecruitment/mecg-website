CREATE OR REPLACE FUNCTION rush.applicant_dashboard()
  RETURNS TABLE (
    application_id   text,
    applicant_name   text,
    cycle_name       text,
    display_status   text,
    released_outcome rush.decision_outcome,
    released_at      timestamp with time zone,
    has_resume       boolean,
    responses        jsonb,
    offer_response   text,
    survey_submitted boolean
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select a.id,p.name,c.name,
    case when d.id is not null then d.outcome::text when a.status in ('OFFERED','WAITLISTED','REJECTED') then 'FINAL_REVIEW' else a.status::text end,
    d.outcome,d.released_at,a.resume_storage_path is not null,
    coalesce((select jsonb_agg(jsonb_build_object('key',r.question_key,'prompt',r.question_text,'answer',r.response_text) order by r.created_at) from rush.application_responses r where r.application_id=a.id),'[]'::jsonb),
    case when d.id is not null and d.outcome='OFFER' then a.offer_response else null end,
    a.process_survey_submitted_at is not null
  from rush.pnms p join rush.applications a on a.pnm_id=p.id join rush.rush_cycles c on c.id=a.cycle_id
  left join lateral (select x.id,x.outcome,x.released_at from rush.decisions x where x.application_id=a.id and x.status='RELEASED' order by x.released_at desc limit 1) d on true
  where p.auth_user_id=rush.actor_id() order by a.created_at desc;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."applicant_dashboard"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."applicant_dashboard"() FROM PUBLIC;
