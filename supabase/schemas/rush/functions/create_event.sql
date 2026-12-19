CREATE OR REPLACE FUNCTION rush.create_event (
  target_cycle_id  text,
  event_name       text,
  event_starts_at  timestamp with time zone,
  opens_at         timestamp with time zone,
  closes_at        timestamp with time zone,
  event_kind       text                     DEFAULT 'GENERAL'::text,
  event_location   text                     DEFAULT NULL::text,
  event_visibility text                     DEFAULT 'INTERNAL'::text,
  event_ends_at    timestamp with time zone DEFAULT NULL::timestamp WITH time zone
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$ declare raw_token text:=gen_random_uuid()::text||gen_random_uuid()::text; event_id text; begin if not rush.has_cycle_capability(target_cycle_id,'EVENTS') then raise exception 'forbidden' using errcode='42501'; end if; if not exists(select 1 from rush.rush_cycles where id=target_cycle_id and status not in ('CLOSED','ARCHIVED')) then raise exception 'cycle closed' using errcode='55000'; end if; if char_length(trim(event_name)) not between 1 and 160 or closes_at<=opens_at then raise exception 'invalid event' using errcode='22023'; end if; if event_visibility not in ('PUBLIC','INVITE','INTERNAL') then raise exception 'invalid visibility' using errcode='22023'; end if; insert into rush.events(cycle_id,name,kind,status,starts_at,ends_at,location,visibility,checkin_opens_at,checkin_closes_at,checkin_token_digest) values(target_cycle_id,trim(event_name),coalesce(nullif(trim(event_kind),''),'GENERAL'),'PUBLISHED',event_starts_at,event_ends_at,nullif(trim(event_location),''),event_visibility,opens_at,closes_at,encode(extensions.digest(raw_token,'sha256'),'hex')) returning id into event_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle_id,'EVENT_CREATED','Event',event_id); return jsonb_build_object('id',event_id,'checkinToken',raw_token); end $function$;

GRANT EXECUTE
  ON FUNCTION "rush"."create_event"(text, text, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone, text, text, text, timestamp WITH time zone)
  TO "authenticated", "postgres", "service_role";

REVOKE ALL
  ON FUNCTION "rush"."create_event"(text, text, timestamp WITH time zone, timestamp WITH time zone, timestamp WITH time zone, text, text, text, timestamp WITH time zone)
  FROM PUBLIC;
