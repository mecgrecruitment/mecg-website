-- Functions that nothing calls: no app code, script, SQL body, policy, view or
-- trigger. Signatures are exact and there is no CASCADE, so an unexpected
-- dependency stops the migration.

drop function if exists rush.set_applicant_profile(text, text, text, text);
drop function if exists rush.create_resume_upload();
drop function if exists rush.my_member_record(text);
drop function if exists rush.board_can_view_resume(text);

-- Per-row RLS helpers replaced by the set-returning actor_*_ids() functions.
drop function if exists rush.owns_application(text);
drop function if exists rush.actor_has_application_in_cycle(text);
drop function if exists rush.actor_can_read_colleague_profile(uuid);
drop function if exists rush.actor_is_assigned_evaluator(text);
drop function if exists rush.actor_manages_application_cycle(text);

-- Superseded draft functions whose browser access was already revoked.
drop function if exists rush.discard_evaluation_draft(text);
drop function if exists rush.get_screening_review_draft(text);

-- Speed Dating group grading. The app grades through my_speed_dating_roster;
-- the speed_dating_pair* tables stay because that roster still reads them.
drop function if exists rush.start_speed_dating_group(text, text[], integer, integer);
drop function if exists rush.discard_speed_dating_group(text);
drop function if exists rush.my_speed_dating_pairs(text);
drop function if exists rush.speed_dating_pair_setup(text);
drop function if exists rush.submit_speed_dating_pair(text, jsonb);

-- Enum types left behind when the phase-0 public schema objects were dropped.
drop type if exists public.member_role;
drop type if exists public.candidate_stage;
drop type if exists public.candidate_status;
drop type if exists public.reaction_value;
drop type if exists public.vote_value;
drop type if exists public.decision_value;
drop type if exists public.hash_visibility;
drop type if exists public.audit_action;
drop type if exists public.membership_request_status;
drop type if exists public.event_type;

comment on function rush.prune_rate_limits() is
  'Deletes rate_limits rows older than 1 day. Run by the prune-rate-limits pg_cron job.';
