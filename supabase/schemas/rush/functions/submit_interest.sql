CREATE OR REPLACE FUNCTION rush.submit_interest (
  full_name  text,
  email      text,
  uniqname   text DEFAULT NULL::text,
  class_year text DEFAULT NULL::text,
  how_heard  text DEFAULT NULL::text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_cycle_id text; result_id text; normalized_email text;
begin
  if char_length(trim(full_name)) not between 1 and 120 or char_length(trim(email)) not between 3 and 254 then
    raise exception 'invalid interest details' using errcode='22023';
  end if;
  normalized_email := lower(trim(submit_interest.email));
  if not rush.check_rate_limit('interest-signup:' || normalized_email) then
    raise exception 'too many requests' using errcode='53400';
  end if;
  select id into v_cycle_id from rush.rush_cycles where status in ('DRAFT','OPEN','IN_PROCESS') order by created_at desc limit 1;
  if v_cycle_id is null then raise exception 'recruitment is not open' using errcode='55000'; end if;
  insert into rush.interest_signups as signup (cycle_id, name, email, uniqname, class_year, how_heard)
  values (
    v_cycle_id,
    trim(full_name),
    normalized_email,
    nullif(lower(trim(submit_interest.uniqname)),''),
    submit_interest.class_year,
    nullif(trim(submit_interest.how_heard),'')
  )
  on conflict on constraint interest_signups_cycle_id_email_key do update set name = excluded.name
  returning signup.id into result_id;
  return result_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_interest"(text, text, text, text, text) TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_interest"(text, text, text, text, text) FROM PUBLIC;
