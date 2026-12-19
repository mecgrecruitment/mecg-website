CREATE OR REPLACE FUNCTION rush.set_referral_status (
  target_referral_id text,
  next_status        text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  referral_row rush.referrals%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into referral_row from rush.referrals where id = target_referral_id for update;
  if referral_row.id is null then raise exception 'referral missing' using errcode = 'P0002'; end if;
  if not (
    rush.has_cycle_role(referral_row.cycle_id, array['BOARD', 'OWNER']::rush.member_role[])
    or rush.has_cycle_capability(referral_row.cycle_id, 'APPLICANT_OPERATIONS')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if next_status is null or next_status not in ('NEW', 'REVIEWED', 'INVITED', 'PASSED') then
    raise exception 'invalid referral status' using errcode = '22023';
  end if;

  update rush.referrals r set status = next_status, updated_at = now()
  where r.id = referral_row.id;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, referral_row.cycle_id, 'REFERRAL_STATUS_SET', 'Referral', referral_row.id,
          jsonb_build_object('previousStatus', referral_row.status, 'nextStatus', next_status));
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_referral_status"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_referral_status"(text, text) FROM PUBLIC;
