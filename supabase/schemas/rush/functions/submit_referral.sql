CREATE OR REPLACE FUNCTION rush.submit_referral (
  target_cycle_id     text,
  referral_name       text,
  referral_email      text,
  referral_year_major text,
  referral_reason     text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  cycle_row rush.rush_cycles%rowtype;
  clean_name text := trim(coalesce(referral_name, ''));
  clean_email text := trim(coalesce(referral_email, ''));
  clean_year_major text := trim(coalesce(referral_year_major, ''));
  clean_reason text := trim(coalesce(referral_reason, ''));
  clean_normalized_email text := lower(trim(coalesce(referral_email, '')));
  referral_count integer;
  result_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if not rush.has_cycle_role(
    target_cycle_id,
    array['MEMBER', 'BOARD', 'PANEL', 'OWNER', 'RECRUITMENT_COMMITTEE']::rush.member_role[]
  ) then
    raise exception 'membership required' using errcode = '42501';
  end if;
  select * into cycle_row from rush.rush_cycles where id = target_cycle_id;
  if cycle_row.id is null then raise exception 'cycle missing' using errcode = 'P0002'; end if;
  if cycle_row.status in ('CLOSED', 'ARCHIVED') then
    raise exception 'cycle is finished' using errcode = '55000';
  end if;
  if char_length(clean_name) not between 1 and 120 then
    raise exception 'invalid referral name' using errcode = '22023';
  end if;
  if char_length(clean_email) not between 3 and 255 or position('@' in clean_normalized_email) = 0 then
    raise exception 'invalid referral email' using errcode = '22023';
  end if;
  if char_length(clean_year_major) > 120 then
    raise exception 'invalid referral year and major' using errcode = '22023';
  end if;
  if char_length(clean_reason) not between 1 and 2000 then
    raise exception 'invalid referral reason' using errcode = '22023';
  end if;
  select count(*) into referral_count
  from rush.referrals r
  where r.cycle_id = target_cycle_id and r.referrer_id = actor;
  if referral_count >= 20 then
    raise exception 'referral limit reached for this cycle' using errcode = '53400';
  end if;

  begin
    insert into rush.referrals (cycle_id, referrer_id, name, email, normalized_email, year_major, reason)
    values (target_cycle_id, actor, clean_name, clean_email, clean_normalized_email, clean_year_major, clean_reason)
    returning id into result_id;
  exception when unique_violation then
    raise exception 'you already referred this person' using errcode = '23505';
  end;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (actor, target_cycle_id, 'REFERRAL_SUBMITTED', 'Referral', result_id, '{}'::jsonb);
  return result_id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."submit_referral"(text, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."submit_referral"(text, text, text, text, text) FROM PUBLIC;
