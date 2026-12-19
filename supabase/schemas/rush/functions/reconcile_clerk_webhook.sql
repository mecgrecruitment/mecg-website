CREATE OR REPLACE FUNCTION rush.reconcile_clerk_webhook (
  webhook_event_id      text,
  webhook_event_type    text,
  identity_issuer       text,
  identity_subject      text,
  webhook_occurred_at   timestamp with time zone,
  identity_email        text                     DEFAULT NULL::text,
  identity_display_name text                     DEFAULT NULL::text,
  existing_app_user_id  uuid                     DEFAULT NULL::uuid
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  canonical_event_id text := trim(webhook_event_id);
  canonical_issuer text := trim(trailing '/' from trim(identity_issuer));
  canonical_subject text := trim(identity_subject);
  previous_event_at timestamptz;
  previous_event_type text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if canonical_event_id = '' or canonical_issuer = '' or canonical_subject = '' or webhook_occurred_at is null then
    raise exception 'event id, issuer, subject, and timestamp are required' using errcode = '22023';
  end if;
  if webhook_event_type not in ('user.created', 'user.updated', 'user.deleted') then
    raise exception 'unsupported Clerk webhook event' using errcode = '22023';
  end if;
  if webhook_event_type <> 'user.deleted' and nullif(trim(identity_email), '') is null then
    raise exception 'email is required for Clerk identity provisioning' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(canonical_issuer || chr(31) || canonical_subject, 0));

  if exists (select 1 from rush.clerk_webhook_events e where e.event_id = canonical_event_id) then
    return 'DUPLICATE';
  end if;

  select s.last_event_at, s.last_event_type
  into previous_event_at, previous_event_type
  from rush.clerk_webhook_identity_state s
  where s.issuer = canonical_issuer and s.subject = canonical_subject;

  -- A deletion wins timestamp ties. Other same-time deliveries are harmlessly
  -- deduplicated at the identity cursor because Clerk timestamps have finite
  -- precision and their relative arrival order is not authoritative.
  if previous_event_at > webhook_occurred_at
     or (previous_event_at = webhook_occurred_at
         and (previous_event_type = 'user.deleted' or webhook_event_type <> 'user.deleted')) then
    insert into rush.clerk_webhook_events(event_id, event_type, issuer, subject, occurred_at, outcome)
    values (canonical_event_id, webhook_event_type, canonical_issuer, canonical_subject, webhook_occurred_at, 'STALE');
    return 'STALE';
  end if;

  if webhook_event_type = 'user.deleted' then
    perform rush.disable_external_identity(canonical_issuer, canonical_subject);
  else
    perform rush.ensure_external_identity(
      canonical_issuer,
      canonical_subject,
      identity_email,
      identity_display_name,
      existing_app_user_id
    );
  end if;

  insert into rush.clerk_webhook_events(event_id, event_type, issuer, subject, occurred_at, outcome)
  values (canonical_event_id, webhook_event_type, canonical_issuer, canonical_subject, webhook_occurred_at, 'APPLIED');

  insert into rush.clerk_webhook_identity_state(issuer, subject, last_event_at, last_event_type, last_event_id)
  values (canonical_issuer, canonical_subject, webhook_occurred_at, webhook_event_type, canonical_event_id)
  on conflict (issuer, subject) do update
  set last_event_at = excluded.last_event_at,
      last_event_type = excluded.last_event_type,
      last_event_id = excluded.last_event_id,
      updated_at = now();

  return 'APPLIED';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reconcile_clerk_webhook"(text, text, text, text, timestamp WITH time zone, text, text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."reconcile_clerk_webhook"(text, text, text, text, timestamp WITH time zone, text, text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.reconcile_clerk_webhook(text, text, text, text, timestamp with time zone, text, text, uuid) FROM authenticated;
