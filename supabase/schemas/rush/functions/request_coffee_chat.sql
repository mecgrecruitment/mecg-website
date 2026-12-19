CREATE OR REPLACE FUNCTION rush.request_coffee_chat (
  full_name    text,
  email        text,
  uniqname     text DEFAULT NULL::text,
  major        text DEFAULT NULL::text,
  topics       text DEFAULT NULL::text,
  availability text DEFAULT NULL::text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare v_cycle_id text; result_id text; normalized_email text;
begin
  if char_length(trim(coalesce(full_name, ''))) not between 1 and 120
     or char_length(trim(coalesce(request_coffee_chat.email, ''))) not between 3 and 254
     or position('@' in request_coffee_chat.email) = 0 then
    raise exception 'invalid coffee chat details' using errcode = '22023';
  end if;
  normalized_email := lower(trim(request_coffee_chat.email));
  if not rush.check_rate_limit('coffee-chat-email:' || normalized_email) then
    raise exception 'too many requests' using errcode = '53400';
  end if;
  select id into v_cycle_id from rush.rush_cycles where status in ('DRAFT', 'OPEN', 'IN_PROCESS') order by created_at desc limit 1;
  if v_cycle_id is null then raise exception 'recruitment is not open' using errcode = '55000'; end if;
  insert into rush.coffee_chat_requests as request (cycle_id, name, email, uniqname, major, topics, availability)
  values (
    v_cycle_id,
    trim(full_name),
    normalized_email,
    nullif(lower(trim(request_coffee_chat.uniqname)), ''),
    nullif(trim(request_coffee_chat.major), ''),
    nullif(trim(request_coffee_chat.topics), ''),
    nullif(trim(request_coffee_chat.availability), '')
  )
  on conflict on constraint coffee_chat_requests_cycle_id_email_key do update
    set name = excluded.name, uniqname = coalesce(excluded.uniqname, request.uniqname), major = coalesce(excluded.major, request.major),
        topics = coalesce(excluded.topics, request.topics), availability = coalesce(excluded.availability, request.availability),
        status = case when request.status = 'DECLINED' then 'NEW' else request.status end, updated_at = now()
  returning request.id into result_id;
  return result_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."request_coffee_chat"(text, text, text, text, text, text) TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."request_coffee_chat"(text, text, text, text, text, text) FROM PUBLIC;
