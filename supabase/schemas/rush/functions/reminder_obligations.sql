CREATE OR REPLACE FUNCTION rush.reminder_obligations (
  p_kind         text,
  p_subject_id   text,
  p_recipient_id uuid,
  p_cycle_id     text
)
  RETURNS TABLE (
    kind           text,
    subject_id     text,
    recipient_id   uuid,
    cycle_id       text,
    due_at         timestamp with time zone,
    email          text,
    recipient_name text,
    detail         text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select distinct 'EVALUATION_DUE'::text, r.id, a.evaluator_id, r.cycle_id, r.closes_at,
    p.primary_email, p.display_name, r.name
  from rush.evaluation_assignments a
  join rush.rounds r on r.id = a.round_id
  join rush.profiles p on p.id = a.evaluator_id
  where (p_kind is null or p_kind = 'EVALUATION_DUE')
    and (p_subject_id is null or r.id = p_subject_id)
    and (p_recipient_id is null or a.evaluator_id = p_recipient_id)
    and (p_cycle_id is null or r.cycle_id = p_cycle_id)
    and r.status = 'ACTIVE' and r.closes_at is not null
    and a.status in ('ASSIGNED', 'IN_PROGRESS') and p.active and p.primary_email is not null
  union all
  select 'APPLICATION_DRAFT'::text, app.id, p.id, c.id, c.closes_at,
    p.primary_email, coalesce(nullif(trim(p.display_name), ''), pnm.name), c.name
  from rush.applications app
  join rush.rush_cycles c on c.id = app.cycle_id
  join rush.pnms pnm on pnm.id = app.pnm_id
  join rush.profiles p on p.id = pnm.auth_user_id
  where (p_kind is null or p_kind = 'APPLICATION_DRAFT')
    and (p_subject_id is null or app.id = p_subject_id)
    and (p_recipient_id is null or p.id = p_recipient_id)
    and (p_cycle_id is null or c.id = p_cycle_id)
    and app.status = 'DRAFT' and c.status = 'OPEN' and c.closes_at is not null
    and p.active and p.primary_email is not null;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."reminder_obligations"(text, text, uuid, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."reminder_obligations"(text, text, uuid, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.reminder_obligations(text, text, uuid, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.reminder_obligations(text, text, uuid, text) FROM service_role;
