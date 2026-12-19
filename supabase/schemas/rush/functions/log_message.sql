CREATE OR REPLACE FUNCTION rush.log_message (
  target_application_id text,
  message_kind          text,
  message_recipient     text,
  message_subject       text,
  was_delivered         boolean
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  message_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;

  -- Either the applicant themselves (the intake confirmation) or staff acting
  -- on the cycle (everything else).
  if not (
    exists (select 1 from rush.pnms p where p.id = app_row.pnm_id and p.auth_user_id = actor)
    or rush.has_cycle_role(app_row.cycle_id, array['BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[])
  ) then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into rush.messages (cycle_id, application_id, recipient, subject, kind, delivered)
  values (app_row.cycle_id, app_row.id, trim(message_recipient), trim(message_subject), trim(message_kind), coalesce(was_delivered, false))
  returning id into message_id;
  return message_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."log_message"(text, text, text, text, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."log_message"(text, text, text, text, boolean) FROM PUBLIC;
