CREATE OR REPLACE FUNCTION rush.set_hash_presenting (
  target_cycle_id       text,
  target_application_id text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  live_stage text;
  published_id text;
begin
  if rush.actor_id() is null or not rush.has_cycle_role(target_cycle_id, array['BOARD', 'OWNER']::rush.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Serialize with opening and stage changes. An opening of the previous
  -- applicant must never move phones away from a newer presenter selection.
  perform 1 from rush.rush_cycles where id = target_cycle_id for update;
  live_stage := rush.current_hash_stage(target_cycle_id);
  if live_stage is null then raise exception 'no Hash stage is open' using errcode = '55000'; end if;
  if target_application_id is not null and not exists (
    select 1 from rush.applications a where a.id = target_application_id and a.cycle_id = target_cycle_id
  ) then raise exception 'application missing' using errcode = 'P0002'; end if;

  if target_application_id is not null and not exists (
    select 1 from rush.hash_ballot_openings o where o.application_id = target_application_id and o.stage = live_stage
  ) then
    insert into rush.hash_pending_presenters (cycle_id, application_id)
    values (target_cycle_id, target_application_id)
    on conflict (cycle_id) do update set application_id = excluded.application_id;
  else
    delete from rush.hash_pending_presenters where cycle_id = target_cycle_id;
    published_id := target_application_id;
  end if;
  update rush.rush_cycles set hash_presenting_application_id = published_id where id = target_cycle_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_hash_presenting"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_hash_presenting"(text, text) FROM PUBLIC;
