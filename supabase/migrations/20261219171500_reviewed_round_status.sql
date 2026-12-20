-- Keep the existing state machine, role check, submission locks and audit.
-- The caller must identify the cycle and show which state was reviewed.
-- A freeze also checks the existing aggregate evidence under the round lock
-- shared with grading writers. Coverage gaps remain a Board judgment.
create function rush.set_reviewed_round_status(
  target_cycle_id text,
  target_round_id text,
  expected_status rush.round_status,
  next_status rush.round_status,
  reviewed_coverage jsonb default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actual_status rush.round_status;
  current_coverage jsonb;
begin
  if rush.actor_id() is null or rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select r.status into actual_status from rush.rounds r
    where r.id = target_round_id and r.cycle_id = target_cycle_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  if expected_status is distinct from actual_status or next_status is null or next_status = actual_status then
    raise exception 'round status changed' using errcode = '55000';
  end if;
  if next_status = 'FROZEN' then
    if jsonb_typeof(reviewed_coverage) is distinct from 'object'
       or jsonb_typeof(reviewed_coverage->'checkedAt') is distinct from 'string' then
      raise exception 'round review required' using errcode = '22023';
    end if;
    current_coverage := rush.round_close_summary(target_round_id);
    -- The timestamp changes at every read. Compare all eight identity,
    -- status and count fields, including zero values.
    if current_coverage - 'checkedAt' is distinct from reviewed_coverage - 'checkedAt' then
      raise exception 'round coverage changed' using errcode = '55000';
    end if;
  elsif reviewed_coverage is not null then
    raise exception 'unexpected round review' using errcode = '22023';
  end if;
  perform rush.set_round_status(target_round_id, next_status);
  return jsonb_build_object('cycleId',target_cycle_id,'roundId',target_round_id,
    'previousStatus',actual_status,'status',next_status);
end;
$$;
-- Retain the original helper for the privileged workflow verifier and this
-- security-definer wrapper. Browser credentials cannot bypass the review.
revoke execute on function rush.set_round_status(text,rush.round_status) from public, anon, authenticated;
revoke all on function rush.set_reviewed_round_status(text,text,rush.round_status,rush.round_status,jsonb)
  from public, anon, service_role;
grant execute on function rush.set_reviewed_round_status(text,text,rush.round_status,rush.round_status,jsonb)
  to authenticated;
