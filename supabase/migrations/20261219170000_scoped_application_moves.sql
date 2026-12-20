-- Bind a manual pipeline move to the cycle and stage the operator saw. The
-- existing transition function still owns recusal, enrollment and audit rules.
create function rush.move_application_stage(
  target_cycle_id text, target_application_id text,
  expected_status rush.application_status, next_status rush.application_status
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare previous rush.application_status;
begin
  if rush.has_cycle_capability(target_cycle_id, 'APPLICANT_OPERATIONS') is not true then
    raise exception 'Recruitment access required' using errcode = '42501';
  end if;
  if expected_status is null or expected_status = 'DRAFT' or next_status is null or expected_status = next_status
    or next_status in ('DRAFT','INVITED','OFFERED','WAITLISTED','REJECTED','WITHDRAWN') then
    raise exception 'Invalid manual stage change' using errcode = '22023';
  end if;
  select a.status into previous from rush.applications a
    where a.id = target_application_id and a.cycle_id = target_cycle_id
    for update;
  if not found then
    raise exception 'Application missing' using errcode = 'P0002';
  end if;
  if previous is distinct from expected_status then
    raise exception 'Application stage changed' using errcode = '55000';
  end if;
  perform rush.set_application_status(target_application_id, next_status);
  return jsonb_build_object('cycleId', target_cycle_id, 'applicationId', target_application_id,
    'previousStatus', previous, 'status', next_status);
end;
$$;
-- Keep the transition writer available to the definer above. Signed-in
-- clients must supply the cohort and the status they actually reviewed.
revoke execute on function rush.set_application_status(text,rush.application_status)
  from public, anon, authenticated;
revoke all on function rush.move_application_stage(text,text,rush.application_status,rush.application_status) from public, anon, service_role;
grant execute on function rush.move_application_stage(text,text,rush.application_status,rush.application_status) to authenticated;
