CREATE OR REPLACE FUNCTION rush.save_member_standing_thresholds (
  target_cycle_id    text,
  expected_revision  integer,
  min_attendance_pct integer,
  min_projects       integer,
  require_onboarding boolean
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); current_revision integer; saved rush.member_standing_settings%rowtype;
begin
 if target_cycle_id is null or not rush.standing_is_board(target_cycle_id) then
  raise exception 'Board access required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision<0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if min_attendance_pct is null or min_attendance_pct not between 0 and 100
  or min_projects is null or min_projects not between 0 and 10 or require_onboarding is null then
  raise exception 'Check the standing thresholds' using errcode='22023'; end if;
 insert into rush.member_standing_settings(cycle_id) values(target_cycle_id) on conflict do nothing;
 select s.revision into current_revision from rush.member_standing_settings s where s.cycle_id=target_cycle_id for update;
 if current_revision<>expected_revision then
  raise exception 'Thresholds changed. Reload before saving.' using errcode='55000'; end if;
 update rush.member_standing_settings s set min_attendance_pct=save_member_standing_thresholds.min_attendance_pct,
  min_projects=save_member_standing_thresholds.min_projects, require_onboarding=save_member_standing_thresholds.require_onboarding,
  revision=s.revision+1, updated_at=now(), updated_by=actor
  where s.cycle_id=target_cycle_id returning s.* into saved;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(actor,target_cycle_id,'MEMBER_STANDING_THRESHOLDS_SET','Cycle',target_cycle_id,jsonb_build_object(
  'minAttendancePct',saved.min_attendance_pct,'minProjects',saved.min_projects,'requireOnboarding',saved.require_onboarding,'revision',saved.revision));
 return rush.standing_thresholds_json(target_cycle_id);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_member_standing_thresholds"(text, integer, integer, integer, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_member_standing_thresholds"(text, integer, integer, integer, boolean) FROM PUBLIC;
