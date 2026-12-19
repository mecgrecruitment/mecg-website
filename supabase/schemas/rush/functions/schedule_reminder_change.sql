CREATE OR REPLACE FUNCTION rush.schedule_reminder_change()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  case tg_table_name
    when 'applications' then
      if tg_op = 'UPDATE' then
        if (old.status, old.pnm_id, old.cycle_id) is not distinct from (new.status, new.pnm_id, new.cycle_id) then
          return null;
        end if;
      end if;
      perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', new.id, null, null);
    when 'evaluation_assignments' then
      if tg_op = 'UPDATE' then
        if (old.status, old.evaluator_id, old.round_id) is not distinct from (new.status, new.evaluator_id, new.round_id) then
          return null;
        end if;
      end if;
      perform rush.schedule_reminder_obligations('EVALUATION_DUE', new.round_id, new.evaluator_id, null);
    when 'rush_cycles' then
      perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', null, null, new.id);
    when 'rounds' then
      perform rush.schedule_reminder_obligations('EVALUATION_DUE', new.id, null, null);
    when 'profiles' then
      perform rush.schedule_reminder_obligations(null, null, new.id, null);
    when 'pnms' then
      if new.auth_user_id is not null then
        perform rush.schedule_reminder_obligations('APPLICATION_DRAFT', a.id, new.auth_user_id, null)
        from rush.applications a where a.pnm_id = new.id and a.status = 'DRAFT';
      end if;
    when 'reminders_sent' then
      -- A scheduled job may hold a row lock while claiming this ledger entry.
      -- Let existing jobs retry in their own transaction.
      if not exists (
        select 1 from rush.job j where j.idempotency_key =
          'reminder:' || old.kind || ':' || old.subject_id || ':' || old.recipient_id
      ) then
        perform rush.schedule_reminder_obligations(old.kind, old.subject_id, old.recipient_id, null);
      end if;
  end case;
  return null;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."schedule_reminder_change"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."schedule_reminder_change"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.schedule_reminder_change() FROM authenticated;

REVOKE ALL ON FUNCTION rush.schedule_reminder_change() FROM service_role;
