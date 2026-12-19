CREATE OR REPLACE FUNCTION rush.create_resume_upload()
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); v_cycle_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select c.id into v_cycle_id from rush.rush_cycles c
  where c.status = 'OPEN' and (c.opens_at is null or c.opens_at <= now()) and (c.closes_at is null or c.closes_at >= now())
  order by c.created_at desc limit 1;
  if v_cycle_id is null then raise exception 'applications are not open' using errcode = '55000'; end if;
  return actor::text || '/' || v_cycle_id || '/resume.pdf';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."create_resume_upload"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_resume_upload"() FROM PUBLIC;
