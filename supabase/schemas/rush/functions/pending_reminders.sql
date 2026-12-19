CREATE OR REPLACE FUNCTION rush.pending_reminders()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select case
    when auth.role() is distinct from 'service_role' then '[]'::jsonb
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', 'EVALUATION_DUE', 'subjectId', r.id, 'recipientId', a.evaluator_id,
        'email', p.primary_email, 'name', p.display_name, 'detail', r.name, 'dueAt', r.closes_at
      ))
      from rush.evaluation_assignments a
      join rush.rounds r on r.id = a.round_id
      join rush.profiles p on p.id = a.evaluator_id
      where r.status = 'ACTIVE' and r.closes_at is not null
        and r.closes_at between now() and now() + interval '48 hours'
        and a.status in ('ASSIGNED', 'IN_PROGRESS') and p.active and p.primary_email is not null
        and not exists (
          select 1 from rush.reminders_sent s
          where s.kind = 'EVALUATION_DUE' and s.subject_id = r.id and s.recipient_id = a.evaluator_id
        )
    ), '[]'::jsonb)
    || coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', 'APPLICATION_DRAFT', 'subjectId', app.id, 'recipientId', p.id,
        'email', p.primary_email, 'name', coalesce(nullif(trim(p.display_name), ''), pnm.name),
        'detail', c.name, 'dueAt', c.closes_at
      ))
      from rush.applications app
      join rush.rush_cycles c on c.id = app.cycle_id
      join rush.pnms pnm on pnm.id = app.pnm_id
      join rush.profiles p on p.id = pnm.auth_user_id
      where app.status = 'DRAFT' and c.status = 'OPEN' and c.closes_at is not null
        and c.closes_at between now() and now() + interval '48 hours'
        and p.active is not false and p.primary_email is not null
        and not exists (
          select 1 from rush.reminders_sent s
          where s.kind = 'APPLICATION_DRAFT' and s.subject_id = app.id and s.recipient_id = p.id
        )
    ), '[]'::jsonb)
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."pending_reminders"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."pending_reminders"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.pending_reminders() FROM authenticated;
