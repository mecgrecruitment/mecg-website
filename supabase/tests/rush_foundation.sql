begin;
set local role postgres;
set local search_path = extensions, public;
select extensions.plan(372);

-- Keep the original validation and role fixtures on the authenticated
-- settings boundary. These invoker helpers never bypass the cycle guard.
create function pg_temp.save_window_fixture(cycle text, opens timestamptz, closes timestamptz)
returns jsonb language sql as $$
  select rush.save_cycle_settings(cycle, rush.cycle_settings_snapshot(cycle)->>'windowRevision',
    jsonb_build_object('action','SET_CYCLE_WINDOW','opensAt',opens,'closesAt',closes));
$$;
create function pg_temp.save_questions_fixture(cycle text, questions jsonb)
returns integer language plpgsql as $$
begin
  perform rush.save_cycle_settings(cycle, rush.cycle_settings_snapshot(cycle)->>'questionsRevision',
    jsonb_build_object('action','SET_APPLICATION_QUESTIONS','questions',questions));
  return jsonb_array_length(rush.cycle_application_questions(cycle));
end;
$$;

-- Retain these grading fixtures through the revision-guarded public boundary.
create function pg_temp.submit_evaluation_compat(target_assignment_id text,submitted_ratings jsonb,submitted_evidence text)
returns table(evaluation_id text,score numeric) language plpgsql as $$
declare receipt jsonb;
begin
  receipt:=rush.submit_evaluation_v2(target_assignment_id,submitted_ratings,submitted_evidence,
    (rush.get_evaluation_draft_v2(target_assignment_id)->>'revision')::uuid);
  if receipt->>'kind'<>'submitted' then raise exception 'fixture revision conflict' using errcode='40001'; end if;
  evaluation_id:=receipt->>'evaluationId';score:=(receipt->>'score')::numeric;return next;
end $$;
select extensions.has_schema('rush', 'rush schema exists');
select extensions.has_table('rush','profiles','profiles table exists');
select extensions.has_table('rush','rush_cycles','cycles table exists');
select extensions.has_table('rush','applications','applications table exists');
select extensions.has_table('rush','evaluations','evaluations table exists');
select extensions.has_table('rush','audit_events','audit table exists');
select extensions.has_table('rush','application_questions','intake questions exist');
select extensions.has_table('rush','application_responses','intake responses exist');
select extensions.ok(exists(select 1 from pg_indexes where schemaname='rush' and tablename='rush_cycles' and indexname='rush_cycles_one_non_terminal_idx' and indexdef like '%UNIQUE%'), 'only one non-terminal cycle is allowed');
select extensions.ok(exists(select 1 from information_schema.columns where table_schema='rush' and table_name='rubrics' and column_name='minimum_observed_criteria' and is_nullable='NO'), 'rubrics store an explicit minimum observed criterion count');
select extensions.ok(position('observed_count < minimum_observed' in pg_get_functiondef('rush.submit_evaluation(text,jsonb,text)'::regprocedure)) > 0, 'evaluation submission enforces observed count separately from weight coverage');
select extensions.ok(exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'rush' and t.typname = 'member_role' and e.enumlabel = 'RECRUITMENT_COMMITTEE'), 'committee role exists');
select extensions.has_function('rush','has_cycle_capability',array['text','text'],'capability helper exists');
select extensions.has_function('rush','submit_application',array['text','text','text','text','text','text','text','text','jsonb','boolean','text','text','text','text'],'application function exists');
select extensions.has_function('rush','submit_evaluation',array['text','jsonb','text'],'evaluation function exists');
select extensions.has_function('rush','declare_conflict',array['text','text'],'conflict function exists');
select extensions.has_function('rush','is_decision_ready',array['text'],'shared decision-readiness predicate exists');
select extensions.has_function('rush','assert_decision_ready',array['text'],'shared decision-readiness guard exists');
select extensions.ok(position('assert_decision_ready' in pg_get_functiondef('rush.create_decision(text,text,rush.decision_outcome,text)'::regprocedure)) > 0 and position('assert_decision_ready' in pg_get_functiondef('rush.apply_hash_result(text)'::regprocedure)) > 0 and position('assert_decision_ready' in pg_get_functiondef('rush.release_decision(text)'::regprocedure)) > 0, 'manual, vote-derived, and release decision paths share one evidence gate');
select extensions.ok(position('EVALUATOR_REPLACED_AFTER_CONFLICT' in pg_get_functiondef('rush.declare_conflict(text,text)'::regprocedure)) > 0 and position('EVALUATOR_REPLACEMENT_REQUIRED' in pg_get_functiondef('rush.declare_conflict(text,text)'::regprocedure)) > 0, 'formal evaluator conflicts create or visibly request a replacement');
select extensions.has_table('rush','evaluation_drafts','private cross-device evaluation drafts exist');
select extensions.has_function('rush','get_evaluation_draft',array['text'],'evaluator draft retrieval exists');
select extensions.has_function('rush','save_evaluation_draft',array['text','jsonb','text'],'evaluator draft autosave exists');
select extensions.has_function('rush','discard_evaluation_draft',array['text'],'evaluator draft cleanup exists');
select extensions.has_table('rush','round_participations','round participation snapshots exist');
select extensions.has_function('rush','is_speed_dating_screening_ready',array['text'],'Speed Dating screening gate exists');
select extensions.has_function('rush','advance_to_speed_dating',array['text','text[]'],'atomic Speed Dating advancement exists');
select extensions.has_function('rush','application_draft',array[]::text[],'caller-scoped application draft retrieval exists');
select extensions.has_function('rush','save_application_draft',array['jsonb'],'caller-scoped application draft autosave exists');
select extensions.has_table('rush','member_onboarding_items','accepted-offer onboarding checklist exists');
select extensions.has_function('rush','my_member_onboarding',array[]::text[],'applicant onboarding view exists');
select extensions.has_function('rush','set_member_onboarding_completion',array['text','text','boolean'],'audited Board onboarding completion exists');
select extensions.has_function('rush','event_observation_roster',array['text'],'qualitative event observation roster exists');
select extensions.has_function('rush','submit_event_observation',array['text','text','text[]','text'],'qualitative event observation submission exists');
select extensions.has_table('rush','screening_review_drafts','private anonymous-screening drafts exist');
select extensions.has_function('rush','save_screening_review_draft',array['text','jsonb','text','text'],'anonymous-screening draft autosave exists');
select extensions.has_function('rush','next_screening_assignment',array['text'],'reviewers can continue to their next anonymous assignment');
select extensions.has_function('rush','cancel_my_event_rsvp',array['text'],'applicant event cancellation exists');
select extensions.has_function('rush','reschedule_my_event_rsvp',array['text','text'],'applicant event rescheduling exists');
select extensions.has_function('rush','cancel_my_buddy_booking',array['text'],'applicant member-chat cancellation exists');
select extensions.has_function('rush','reschedule_my_buddy_booking',array['text','text'],'applicant member-chat rescheduling exists');
select extensions.has_table('rush','round_calibration_acknowledgements','rubric calibration acknowledgements exist');
select extensions.has_function('rush','acknowledge_round_calibration',array['text','text'],'evaluators can acknowledge the active rubric');
select extensions.has_function('rush','recruitment_analytics',array['text'],'privacy-safe post-cycle recruitment analytics exist');
select extensions.ok(not exists(
  select 1 from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='rush'
    and p.prokind in ('f','p')
    and pg_get_functiondef(p.oid) like '%auth.uid()%'
), 'all Rush functions use provider-neutral actor identity');
select extensions.has_function('rush','create_decision',array['text','text','rush.decision_outcome','text'],'decision function exists');
select extensions.has_function('rush','approve_decision',array['text'],'approval function exists');
select extensions.has_function('rush','release_decision',array['text'],'release function exists');
select extensions.has_function('rush','set_application_status',array['text','rush.application_status'],'status function exists');
select extensions.has_function('rush','create_event_slot',array['text','timestamptz','timestamptz','integer'],'event slot function exists');
select extensions.has_function('rush','rotate_event_token',array['text'],'token rotation function exists');
select extensions.has_function('rush','create_case_group',array['text','text','text'],'case group function exists');
select extensions.has_function('rush','assign_case_group',array['text','text'],'case assignment function exists');
select extensions.has_function('rush','set_decision_preview',array['text','text'],'decision preview function exists');
select extensions.has_table('rush','application_documents','resume document lifecycle table exists');
select extensions.has_function('rush','begin_resume_upload',array['text','integer'],'resume upload start function exists');
select extensions.has_function('rush','pending_resume_upload',array['text'],'pending resume lookup exists');
select extensions.has_function('rush','finalize_resume_upload',array['text','integer','text','integer'],'resume finalization function exists');
select extensions.has_function('rush','reject_resume_upload',array['text','text'],'resume rejection function exists');
select extensions.has_function('rush','my_ready_resume',array['text'],'applicant ready-resume lookup exists');
select extensions.has_function('rush','authorize_resume_access',array['text'],'internal resume authorization exists');
select extensions.has_function('rush','my_application_submission_status',array[]::text[],'ambiguous submission reconciliation exists');
select extensions.ok(has_function_privilege('authenticated','rush.my_application_submission_status()','EXECUTE') and not has_function_privilege('anon','rush.my_application_submission_status()','EXECUTE'), 'submission reconciliation is authenticated and not anonymous');
select extensions.ok(exists(select 1 from pg_constraint where conrelid='rush.notification_outbox'::regclass and conname='notification_outbox_template_key_check' and pg_get_constraintdef(oid) like '%APPLICATION_RECEIVED%'), 'the durable outbox accepts application receipts');
select extensions.has_function('rush','submit_application_reliable',array['text','text','text','text','text','text','text','text','jsonb','boolean','text','text','text','text'],'versioned application submission with transactional receipt exists');
select extensions.ok(position('APPLICATION_RECEIVED' in pg_get_functiondef('rush.claim_notification(text)'::regprocedure)) > 0, 'notification claims expose application receipts to the existing delivery worker');
select extensions.ok(position('savedAt' in pg_get_functiondef('rush.application_draft()'::regprocedure)) = 0, 'standalone draft reads remain compatible with old application parsers');
select extensions.ok(position('savedAt' in pg_get_functiondef('rush.intake_schema()'::regprocedure)) = 0, 'intake draft reads remain compatible with old application parsers');
select extensions.ok(
  position('join rush.application_questions' in lower(pg_get_functiondef('rush.application_draft()'::regprocedure))) > 0
  and position('join rush.application_questions' in lower(pg_get_functiondef('rush.intake_schema()'::regprocedure))) > 0,
  'NEEDS_INFO recovery excludes answers for questions that no longer exist'
);
select extensions.ok(position('24 hours' in pg_get_functiondef('rush.begin_resume_upload(text,integer)'::regprocedure)) > 0 and position('READY' in pg_get_functiondef('rush.begin_resume_upload(text,integer)'::regprocedure)) > 0, 'resume replacement quota combines an expiring attempt window with live-document counting');
select extensions.has_function('rush','begin_headshot_upload',array['text'],'headshot upload start function exists');
select extensions.has_function('rush','attach_headshot',array['text'],'headshot attach function exists');
select extensions.has_function('rush','authorize_headshot_access',array['text'],'internal headshot authorization exists');
select extensions.has_function('rush','my_headshot',array[]::text[],'applicant headshot lookup exists');
select extensions.ok(position('CANDIDATE_ACCESS' in pg_get_functiondef('rush.authorize_headshot_access(text)'::regprocedure)) > 0 and position('actor_has_application_conflict' in pg_get_functiondef('rush.authorize_headshot_access(text)'::regprocedure)) > 0, 'headshot access uses the same candidate-access and recusal rules as the resume');
select extensions.ok((select not public and file_size_limit = 1048576 and allowed_mime_types = array['image/webp','image/jpeg'] from storage.buckets where id='candidate-photos'), 'the candidate-photos bucket is private, capped, and image only');
select extensions.ok(not exists(select 1 from pg_policy where polrelid='storage.objects'::regclass and pg_get_expr(coalesce(polqual,polwithcheck),'storage.objects'::regclass) like '%candidate-photos%'), 'candidate-photos has no storage policies: every read and write is server-side');
select extensions.has_function('rush','create_screening_batch',array['text','uuid[]'],'screening batch function exists');
select extensions.has_function('rush','screening_admin_overview',array['text'],'screening overview function exists');
select extensions.has_function('rush','freeze_screening_batch',array['text'],'screening freeze function exists');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='has_cycle_capability' and p.prosecdef and p.proconfig @> array['search_path=""']), 'capability helper is security definer with empty search path');
select extensions.ok(position('rubric_criteria' in pg_get_functiondef('rush.create_screening_batch(text,uuid[])'::regprocedure)) > 0, 'screening batch inserts default criteria');
select extensions.ok(position('invalid response content' in pg_get_functiondef('rush.update_screening_packet_content(text,jsonb)'::regprocedure)) > 0, 'screening response validation exists');
select extensions.ok(position('proposal contains an ineligible assignment' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'screening assignment eligibility validation exists');
select extensions.ok(position('reviewer capacity exceeded' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'screening capacity validation exists');
select extensions.ok(position('three submitted reviews are required' in pg_get_functiondef('rush.freeze_screening_batch(text)'::regprocedure)) > 0, 'screening freeze completeness validation exists');
select extensions.ok(position('jsonb_build_object(''assignments'',inserted_count)' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'distribution audit includes assignment count');
select extensions.ok(position('FINAL_REVIEW' in pg_get_functiondef('rush.set_application_status(text,rush.application_status)'::regprocedure)) > 0 and position('next_status=''DRAFT''' in pg_get_functiondef('rush.set_application_status(text,rush.application_status)'::regprocedure)) = 0, 'application transition graph is forward-only');
select extensions.ok(position('is_active_screening_reviewer' in pg_get_functiondef('rush.member_applicants(text)'::regprocedure)) > 0, 'active screening reviewers are excluded from applicants');
select extensions.ok(position('NOT COALESCE((cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles()' in pg_get_expr((select polqual from pg_policy where polname='applications_read_internal' and polrelid='rush.applications'::regclass),'rush.applications'::regclass)) > 0, 'application access excludes active reviewers');
select extensions.ok(position('NOT COALESCE((cycle_id IN ( SELECT rush.actor_active_screening_reviewer_cycles()' in pg_get_expr((select polqual from pg_policy where polname='applications_read_internal' and polrelid='rush.applications'::regclass),'rush.applications'::regclass)) > 0 and position('NOT COALESCE((id IN ( SELECT rush.actor_conflicted_application_ids()' in pg_get_expr((select polqual from pg_policy where polname='applications_read_internal' and polrelid='rush.applications'::regclass),'rush.applications'::regclass)) > 0, 'evaluator access preserves reviewer and conflict guards');
select extensions.ok(position('invalid assignment identifiers' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0 and position('22023' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'assignment identifiers validate before UUID casts');
select extensions.ok(position('duplicate assignment proposal' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'duplicate packet reviewer pairs are rejected');
select extensions.ok(position('jsonb_typeof(x->''question'')<>''string''' in pg_get_functiondef('rush.update_screening_packet_content(text,jsonb)'::regprocedure)) > 0 and position('char_length(trim(x->>''question''))=0' in pg_get_functiondef('rush.update_screening_packet_content(text,jsonb)'::regprocedure)) > 0, 'packet responses require non-empty strings');
select extensions.ok(position('required_count' in pg_get_functiondef('rush.freeze_screening_batch(text)'::regprocedure)) > 0 and position('<>3' in pg_get_functiondef('rush.freeze_screening_batch(text)'::regprocedure)) = 0, 'screening freeze uses batch review count');
select extensions.ok(position('slot outside event bounds' in pg_get_functiondef('rush.create_event_slot(text,timestamptz,timestamptz,integer)'::regprocedure)) > 0 and position('between 1 and 80' in pg_get_functiondef('rush.create_event_slot(text,timestamptz,timestamptz,integer)'::regprocedure)) > 0, 'event slots enforce event bounds and table capacity');
select extensions.ok(position('for share' in lower(pg_get_functiondef('rush.create_event_slot(text,timestamptz,timestamptz,integer)'::regprocedure))) > 0, 'event slot creation coordinates with event-bound updates through a row lock');
select extensions.ok(position('existing slot outside event bounds' in pg_get_functiondef('rush.update_event(text,text,text,text,text,timestamptz,timestamptz,timestamptz,timestamptz)'::regprocedure)) > 0 and position('for update' in lower(pg_get_functiondef('rush.update_event(text,text,text,text,text,timestamptz,timestamptz,timestamptz,timestamptz)'::regprocedure))) > 0, 'event updates lock and validate existing slots');
select extensions.ok(position('workflow_test_claims(applicant_id,''service_role'')' in pg_get_functiondef('rush.verify_full_workflow(uuid,uuid,uuid)'::regprocedure)) > 0 and position('submit_application_self_test' in pg_get_functiondef('rush.verify_full_workflow(uuid,uuid,uuid)'::regprocedure)) > 0, 'workflow verifier retains the service-role claim for its guarded fixture call');
select extensions.ok(exists(select 1 from pg_proc p where p.oid='rush.workflow_test_claims(uuid,text)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']), 'workflow test claims helper is a hardened security definer');
select extensions.ok(not has_function_privilege('authenticated','rush.workflow_test_claims(uuid,text)','EXECUTE') and not has_function_privilege('service_role','rush.workflow_test_claims(uuid,text)','EXECUTE'), 'workflow test claims helper is reachable only inside the verifier');
select extensions.has_function('rush','release_screening_results',array['text'],'frozen screening results have an explicit owner-controlled release boundary (behavior verified in screening_release_visibility.sql)');
select extensions.ok(position('CLOSED' in pg_get_functiondef('rush.has_cycle_capability(text,text)'::regprocedure)) > 0 and position('ARCHIVED' in pg_get_functiondef('rush.has_cycle_capability(text,text)'::regprocedure)) > 0 and position('ROUND_COORDINATION' in pg_get_functiondef('rush.has_cycle_capability(text,text)'::regprocedure)) = 0 and position('ATTENDANCE_EXPORT' in pg_get_functiondef('rush.has_cycle_capability(text,text)'::regprocedure)) = 0 and position('DECISION_PREVIEW' in pg_get_functiondef('rush.has_cycle_capability(text,text)'::regprocedure)) = 0, 'committee capabilities end for closed cycles and exclude transitions, export, and preview');
select extensions.ok(position('has_cycle_role' in pg_get_functiondef('rush.set_round_status(text,rush.round_status)'::regprocedure)) > 0 and position('ROUND_COORDINATION' in pg_get_functiondef('rush.set_round_status(text,rush.round_status)'::regprocedure)) = 0, 'round transitions retain strict board authorization');
select extensions.ok(position('has_cycle_role' in pg_get_functiondef('rush.export_attendance(text)'::regprocedure)) > 0 and position('has_cycle_capability' in pg_get_functiondef('rush.export_attendance(text)'::regprocedure)) = 0, 'attendance export retains strict board authorization');
select extensions.ok(position('has_cycle_role' in pg_get_functiondef('rush.set_decision_preview(text,text)'::regprocedure)) > 0 and position('DECISION_PREVIEW' in pg_get_functiondef('rush.set_decision_preview(text,text)'::regprocedure)) = 0, 'decision preview retains strict panel authorization');
select extensions.ok(position('resource' in pg_get_expr((select polqual from pg_policy where polname='audit_events_read_internal' and polrelid='rush.audit_events'::regclass),'rush.audit_events'::regclass)) > 0 and position('''Decision''' in pg_get_expr((select polqual from pg_policy where polname='audit_events_read_internal' and polrelid='rush.audit_events'::regclass),'rush.audit_events'::regclass)) = 0 and position('''Evaluation''' in pg_get_expr((select polqual from pg_policy where polname='audit_events_read_internal' and polrelid='rush.audit_events'::regclass),'rush.audit_events'::regclass)) = 0, 'committee audit policy excludes decision and evaluation evidence');
select extensions.ok(position('m.rolein(''RECRUITMENT_COMMITTEE'',''BOARD'',''OWNER'')' in replace(pg_get_functiondef('rush.is_eligible_screening_reviewer(text,uuid)'::regprocedure), ' ', '')) > 0 and position('m.role=''PANEL''' in replace(pg_get_functiondef('rush.is_eligible_screening_reviewer(text,uuid)'::regprocedure), ' ', '')) > 0 and position('notexists' in replace(lower(pg_get_functiondef('rush.is_eligible_screening_reviewer(text,uuid)'::regprocedure)), ' ', '')) > 0, 'screening eligibility accepts active Recruitment Committee, Board and Owner members and excludes Panel');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.is_active_screening_reviewer(text)'::regprocedure)) > 0, 'active screening reviewer rechecks current role eligibility');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.my_screening_queue(text)'::regprocedure)) > 0, 'reviewer queue rechecks current role eligibility');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.screening_assignment_detail(text)'::regprocedure)) > 0, 'reviewer detail rechecks current role eligibility');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.submit_screening_review(text,jsonb,text,text)'::regprocedure)) > 0, 'review submission rechecks current role eligibility');
select extensions.ok(
  exists(
    select 1 from pg_constraint
    where conrelid = 'rush.screening_ratings'::regclass
      and conname = 'screening_ratings_extreme_score_note_check'
  ),
  'screening ratings enforce evidence notes for scores 1 and 5'
);
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.recuse_screening_assignment(text,text)'::regprocedure)) > 0, 'reviewer recusal rechecks current role eligibility');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.screening_assignment_inputs(text)'::regprocedure)) > 0, 'assignment inputs exclude reviewers whose roles changed');
select extensions.ok(position('is_eligible_screening_reviewer' in pg_get_functiondef('rush.commit_screening_assignments(text,jsonb,text,jsonb)'::regprocedure)) > 0, 'assignment commit rejects reviewers whose roles changed');
select extensions.has_function('rush','workspace_context',array['text'],'workspace context retains its cycle-bound signature');
select extensions.ok(exists(select 1 from pg_proc p where p.oid='rush.workspace_context(text)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']), 'workspace context is a security definer with an empty search path');
select extensions.ok(has_function_privilege('authenticated','rush.workspace_context(text)','EXECUTE') and not has_function_privilege('anon','rush.workspace_context(text)','EXECUTE'), 'workspace context ACL excludes anonymous callers');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.workspace_context(text)'::regprocedure)) > 0 and position('target_cycle_id' in pg_get_functiondef('rush.workspace_context(text)'::regprocedure)) > 0, 'workspace context binds authorization and results to the requested cycle');
select extensions.has_function('rush','export_group_case_backup',array['text','text'],'Group Case backup export retains its cycle and round signature');
select extensions.ok(exists(select 1 from pg_proc p where p.oid='rush.export_group_case_backup(text,text)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']), 'Group Case backup export is a security definer with an empty search path');
select extensions.ok(has_function_privilege('authenticated','rush.export_group_case_backup(text,text)','EXECUTE') and not has_function_privilege('anon','rush.export_group_case_backup(text,text)','EXECUTE'), 'Group Case backup export ACL excludes anonymous callers');
select extensions.ok(position('GROUP_CASE_BACKUP_EXPORTED' in pg_get_functiondef('rush.export_group_case_backup(text,text)'::regprocedure)) > 0 and position('BOARD' in pg_get_functiondef('rush.export_group_case_backup(text,text)'::regprocedure)) > 0 and position('OWNER' in pg_get_functiondef('rush.export_group_case_backup(text,text)'::regprocedure)) > 0, 'Group Case backup downloads are Board-gated and audited');
select extensions.has_function('rush','submit_speed_dating_pair',array['text','jsonb'],'Speed Dating pair submission exists');
select extensions.ok(exists(select 1 from pg_proc p where p.oid='rush.submit_speed_dating_pair(text,jsonb)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']), 'Speed Dating pair submission is a security definer with an empty search path');
select extensions.ok(has_function_privilege('authenticated','rush.submit_speed_dating_pair(text,jsonb)','EXECUTE') and not has_function_privilege('anon','rush.submit_speed_dating_pair(text,jsonb)','EXECUTE'), 'Speed Dating pair submission ACL excludes anonymous callers');
select extensions.ok(position('rush.submit_evaluation' in pg_get_functiondef('rush.submit_speed_dating_pair(text,jsonb)'::regprocedure)) > 0 and position('jsonb_array_length(submitted_members) not between 1 and 3' in pg_get_functiondef('rush.submit_speed_dating_pair(text,jsonb)'::regprocedure)) > 0, 'pair submission validates a one to three applicant group and uses the locked individual evaluation contract');
select extensions.ok(position('SPEED_DATING_PAIR_SUBMITTED' in pg_get_functiondef('rush.submit_speed_dating_pair(text,jsonb)'::regprocedure)) > 0 and position('update rush.speed_dating_pair_claims' in pg_get_functiondef('rush.submit_speed_dating_pair(text,jsonb)'::regprocedure)) > 0, 'pair submission closes the claim and records an audit event in the same transaction');
select extensions.has_function('rush','speed_dating_pair_setup',array['text'],'Board Speed Dating pair setup query exists');
select extensions.ok(exists(select 1 from pg_proc p where p.oid='rush.speed_dating_pair_setup(text)'::regprocedure and p.prosecdef and p.proconfig @> array['search_path=""']), 'pair setup query is a security definer with an empty search path');
select extensions.ok(has_function_privilege('authenticated','rush.speed_dating_pair_setup(text)','EXECUTE') and not has_function_privilege('anon','rush.speed_dating_pair_setup(text)','EXECUTE') and position('BOARD' in pg_get_functiondef('rush.speed_dating_pair_setup(text)'::regprocedure)) > 0 and position('OWNER' in pg_get_functiondef('rush.speed_dating_pair_setup(text)'::regprocedure)) > 0, 'pair setup query is authenticated and Board-gated');
select extensions.ok(position('Overall Speed Dating assessment' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) > 0 and position('100, true, 0' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) > 0, 'new cycles default Speed Dating to one required overall criterion');
select extensions.ok(position('update rush.applications' in pg_get_functiondef('rush.approve_decision(text)'::regprocedure)) = 0 and position('LOCKED' in pg_get_functiondef('rush.approve_decision(text)'::regprocedure)) > 0, 'decision approval locks without exposing the application outcome');
select extensions.ok(position('update rush.applications' in pg_get_functiondef('rush.release_decision(text)'::regprocedure)) > 0 and position('OFFERED' in pg_get_functiondef('rush.release_decision(text)'::regprocedure)) > 0 and position('RELEASED' in pg_get_functiondef('rush.release_decision(text)'::regprocedure)) > 0, 'decision release atomically applies the application outcome');
select extensions.ok(position('application withdrawn' in pg_get_functiondef('rush.release_decision(text)'::regprocedure)) > 0, 'releasing a decision re-checks withdrawal under the row lock');
select extensions.ok(position('has_cycle_capability' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0 and position('RECRUITMENT_COMMITTEE' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0, 'committee colleague profiles follow active-cycle capability');
select extensions.ok(position('c.event_id=e.id' in pg_get_functiondef('rush.export_attendance(text)'::regprocedure)) > 0 and position('BOARD' in pg_get_functiondef('rush.export_attendance(text)'::regprocedure)) > 0, 'attendance export counts only events in the target cycle and remains board-only');
select extensions.has_function('rush','grant_membership',array['uuid','text','rush.member_role'],'membership grant function retains its signature');
select extensions.ok(position('screening_reviewers' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('screening_batches' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('sr.reviewer_id=target_user_id' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('b.cycle_id=target_cycle_id' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership grants reject any screening reviewer from the same cycle');
select extensions.ok(position('target_role=''PANEL''' in replace(pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure), ' ', '')) > 0 and position('target_role=''PANEL''' in replace(pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure), ' ', '')) > 0, 'reviewer guard blocks the Panel role on grant and role change');
select extensions.ok(position('has_cycle_role(target_cycle_id,array[''OWNER'']' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership grants remain owner-only');
select extensions.ok(position('rush.actor_id()=target_user_id' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('self grant forbidden' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership grants retain self-grant protection');
select extensions.ok(position('MEMBERSHIP_GRANTED' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('audit_events' in pg_get_functiondef('rush.grant_membership(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership grants retain audit logging');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='grant_membership' and p.prosecdef and p.proconfig @> array['search_path=""']), 'membership grants remain security definer with empty search path');
select extensions.has_function('rush','set_membership_role',array['uuid','text','rush.member_role'],'membership role function exists');
select extensions.ok((select count(*) = 2 from pg_proc p where p.oid in ('rush.set_membership_role(uuid,text,rush.member_role,boolean)'::regprocedure, 'rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure) and p.prosecdef and p.proconfig @> array['search_path=""']), 'membership role changes are security definer with empty search path');
select extensions.ok(has_function_privilege('authenticated','rush.set_membership_role(uuid,text,rush.member_role)','EXECUTE') and not has_function_privilege('anon','rush.set_membership_role(uuid,text,rush.member_role)','EXECUTE') and not has_function_privilege('anon','rush.set_membership_role(uuid,text,rush.member_role,boolean)','EXECUTE') and not has_function_privilege('authenticated','rush.apply_membership_role(uuid,text,rush.member_role)','EXECUTE') and not has_function_privilege('anon','rush.apply_membership_role(uuid,text,rush.member_role)','EXECUTE') and position('rush.set_membership_role(target_user_id, target_cycle_id, target_role, false)' in pg_get_functiondef('rush.set_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('rush.apply_membership_role(target_user_id, target_cycle_id, target_role)' in pg_get_functiondef('rush.set_membership_role(uuid,text,rush.member_role,boolean)'::regprocedure)) > 0, 'membership role ACL excludes anonymous callers and nobody can skip the guarded writer');
select extensions.ok(position('owner required' in pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0 and position('self role change forbidden' in pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership role changes remain owner-only and reject self-promotion');
select extensions.ok(position('screening reviewer cannot receive a privileged role' in pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership role changes protect screening independence');
select extensions.ok(position('cycle must retain an owner' in pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership role changes preserve a cycle owner');
select extensions.ok(position('MEMBERSHIP_ROLE_CHANGED' in pg_get_functiondef('rush.apply_membership_role(uuid,text,rush.member_role)'::regprocedure)) > 0, 'membership role changes retain audit logging');
select extensions.ok(position('committee.role' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0 and position('RECRUITMENT_COMMITTEE' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0 and position('CLOSED' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0 and position('ARCHIVED' in pg_get_functiondef('rush.actor_can_read_colleague_profile(uuid)'::regprocedure)) > 0, 'closed-cycle committee membership restricts additive member profile access');
select extensions.ok(position('CANDIDATE_ACCESS' in pg_get_functiondef('rush.board_can_view_resume(text)'::regprocedure)) > 0 and position('PANEL' in pg_get_functiondef('rush.board_can_view_resume(text)'::regprocedure)) = 0 and position('actor_has_application_conflict' in pg_get_functiondef('rush.board_can_view_resume(text)'::regprocedure)) > 0, 'resume access is limited to candidate-access operators and preserves recusal');
select extensions.ok(position('CANDIDATE_ACCESS' in pg_get_functiondef('rush.authorize_resume_access(text)'::regprocedure)) > 0 and position('PANEL' in pg_get_functiondef('rush.authorize_resume_access(text)'::regprocedure)) = 0 and position('actor_has_application_conflict' in pg_get_functiondef('rush.authorize_resume_access(text)'::regprocedure)) > 0, 'the signed resume route uses the same candidate-access and recusal rules');
select extensions.ok((select p.prosecdef and p.proconfig @> array['search_path=""'] and pg_get_userbyid(p.proowner)='postgres' from pg_proc p where p.oid='rush.actor_can_read_colleague_profile(uuid)'::regprocedure) and (select p.prosecdef and p.proconfig @> array['search_path=""'] and pg_get_userbyid(p.proowner)='postgres' from pg_proc p where p.oid='rush.create_cycle(text)'::regprocedure), 'authorization functions are postgres-owned security definers with empty search paths');
select extensions.ok(has_function_privilege('authenticated','rush.actor_can_read_colleague_profile(uuid)','EXECUTE') and not has_function_privilege('anon','rush.actor_can_read_colleague_profile(uuid)','EXECUTE') and has_function_privilege('authenticated','rush.create_cycle(text)','EXECUTE') and not has_function_privilege('anon','rush.create_cycle(text)','EXECUTE'), 'authorization function ACLs exclude anonymous callers');
select extensions.ok(position('id IN ( SELECT rush.actor_readable_colleague_ids()' in pg_get_expr((select polqual from pg_policy where polname='profiles_read_cycle_colleagues' and polrelid='rush.profiles'::regclass),'rush.profiles'::regclass)) > 0, 'profile colleague policy delegates to the non-recursive helper');
select extensions.ok(position('public.members' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) = 0 and position('rush.memberships' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) > 0 and position('rush.profiles' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) > 0 and position('CYCLE_CREATED' in pg_get_functiondef('rush.create_cycle(text)'::regprocedure)) > 0, 'cycle creation uses active rush identities and retains audit logging');
select extensions.ok((select pg_get_userbyid(p.proowner)='postgres' and p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid='rush.submit_application_self_test(text,text)'::regprocedure), 'workflow fixture is postgres-owned security definer with an empty search path');
select extensions.ok(has_function_privilege('service_role','rush.submit_application_self_test(text,text)','EXECUTE') and not has_function_privilege('anon','rush.submit_application_self_test(text,text)','EXECUTE') and not has_function_privilege('authenticated','rush.submit_application_self_test(text,text)','EXECUTE') and not exists(select 1 from aclexplode((select p.proacl from pg_proc p where p.oid='rush.submit_application_self_test(text,text)'::regprocedure)) a where a.grantee=0 and a.privilege_type='EXECUTE'), 'workflow fixture execute ACL is service-role only');
select extensions.ok(position('auth.role() is distinct from ''service_role''' in pg_get_functiondef('rush.submit_application_self_test(text,text)'::regprocedure)) > 0 and position('service role required' in pg_get_functiondef('rush.submit_application_self_test(text,text)'::regprocedure)) > 0, 'workflow fixture checks service role before writes');
select extensions.ok(
  not exists (
    select 1
    from pg_policy p
    where p.polname in (
      'cycles_read_participant',
      'rounds_read_cycle_participant',
      'rubrics_read_cycle_participant',
      'rubric_criteria_read_cycle_participant',
      'events_read_participant'
    )
      and pg_get_expr(p.polqual, p.polrelid) like '%rush.applications%'
  ),
  'participant read policies do not re-enter applications RLS'
);

insert into auth.users(id,email,raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001','pgtap-profile-owner@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000002','pgtap-profile-member@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000003','pgtap-profile-outsider@example.invalid','{}'::jsonb);
update rush.rush_cycles set status='CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into rush.rush_cycles(id,name,status) values
  ('10000000-0000-4000-8000-000000000011','pgTAP profile cycle','OPEN'),
  ('10000000-0000-4000-8000-000000000012','pgTAP outsider cycle','CLOSED');
select extensions.throws_ok(
  $$insert into rush.rush_cycles(id,name,status) values ('10000000-0000-4000-8000-000000000019','pgTAP forbidden concurrent cycle','DRAFT')$$,
  '23505',
  'duplicate key value violates unique constraint "rush_cycles_one_non_terminal_idx"',
  'a second non-terminal cycle is rejected by the database');
insert into rush.memberships(user_id,cycle_id,role) values
  ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000011','OWNER'),
  ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000011','MEMBER'),
  ('10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000012','MEMBER');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.is(
  rush.workspace_context('10000000-0000-4000-8000-000000000011')->>'cycleId',
  '10000000-0000-4000-8000-000000000011',
  'a member receives workspace context for their active cycle');
select extensions.is(
  (rush.workspace_context('10000000-0000-4000-8000-000000000011')->>'openTaskCount')::integer,
  0,
  'workspace context returns the member task total');
select extensions.throws_ok(
  $$select pg_temp.save_window_fixture('10000000-0000-4000-8000-000000000011','2026-09-08T23:30:00Z','2026-09-11T15:00:00Z')$$,
  '42501','forbidden','a regular member cannot change the application window');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok(
  $$select pg_temp.save_window_fixture('10000000-0000-4000-8000-000000000011','2026-09-11T15:00:00Z','2026-09-08T23:30:00Z')$$,
  '22023','invalid application window','the application window must close after it opens');
select extensions.lives_ok(
  $$select pg_temp.save_window_fixture('10000000-0000-4000-8000-000000000011','2026-09-08T23:30:00Z','2026-09-11T15:00:00Z')$$,
  'an owner can set a valid application window');
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.workspace_context('10000000-0000-4000-8000-000000000011')$$,
  '42501','forbidden','workspace context rejects a member from another cycle');
set local role postgres;
select extensions.is(
  (select opens_at from rush.rush_cycles where id='10000000-0000-4000-8000-000000000011'),
  '2026-09-08T23:30:00Z'::timestamptz,
  'the configured application opening time is stored exactly');
select extensions.ok(
  exists(select 1 from rush.audit_events where cycle_id='10000000-0000-4000-8000-000000000011' and action='APPLICATION_WINDOW_SET' and actor_id='10000000-0000-4000-8000-000000000001'::uuid),
  'application window changes are actor-audited');

insert into rush.events(id,cycle_id,name,status,starts_at,ends_at,checkin_opens_at,checkin_closes_at,checkin_token_digest)
values('10000000-0000-4000-8000-000000000081','10000000-0000-4000-8000-000000000011','pgTAP bounded event','PUBLISHED',
  now() + interval '1 day',now() + interval '1 day 2 hours',now() + interval '23 hours 45 minutes',now() + interval '1 day 2 hours 15 minutes',repeat('8',64));
insert into rush.event_slots(id,event_id,starts_at,ends_at,capacity)
values('10000000-0000-4000-8000-000000000082','10000000-0000-4000-8000-000000000081',now() + interval '1 day 1 hour',now() + interval '1 day 1 hour 30 minutes',8);
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.update_event('10000000-0000-4000-8000-000000000081','pgTAP bounded event','GENERAL','Ross','INTERNAL',
    (select starts_at from rush.events where id='10000000-0000-4000-8000-000000000081'),
    (select starts_at + interval '1 hour 15 minutes' from rush.events where id='10000000-0000-4000-8000-000000000081'),
    (select checkin_opens_at from rush.events where id='10000000-0000-4000-8000-000000000081'),
    (select starts_at + interval '1 hour 20 minutes' from rush.events where id='10000000-0000-4000-8000-000000000081'))$$,
  '22023','existing slot outside event bounds','an event cannot be narrowed around an existing slot');
set local role postgres;

set local "request.jwt.claim.role" = 'service_role';
set local "request.jwt.claims" = '{"role":"service_role"}';
set local role service_role;
select extensions.throws_ok(
  $$select rush.verify_full_workflow('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003')$$,
  'P0001','WORKFLOW_SELF_TEST_PASSED','the full workflow runs while a real non-terminal cycle exists');
set local role postgres;
select extensions.is(
  (select status::text from rush.rush_cycles where id='10000000-0000-4000-8000-000000000011'),
  'OPEN','the workflow sentinel rollback preserves the real active cycle');

create temporary table rush_foundation_results(key text primary key,value bigint);
grant insert,select on rush_foundation_results to authenticated, service_role;
insert into rush_foundation_results values ('fixture_writes_before',
  (select count(*) from rush.applications) +
  (select count(*) from rush.application_documents) +
  (select count(*) from storage.objects));

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('allowed_profile',(select count(*) from rush.profiles where id='10000000-0000-4000-8000-000000000002'::uuid));
insert into rush_foundation_results values ('workspace_cycle',(select count(*) from rush.memberships m join rush.rush_cycles c on c.id=m.cycle_id where m.user_id=rush.actor_id()));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='allowed_profile'),1::bigint,'active cycle owner reads a colleague profile without RLS recursion');
select extensions.is((select value from rush_foundation_results where key='workspace_cycle'),1::bigint,'authenticated workspace lookup joins memberships to cycles without RLS recursion');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.submit_application_self_test('Denied Applicant','workflow-10000000-0000-4000-8000-000000000002@example.invalid')$$,'42501','permission denied for function submit_application_self_test','authenticated callers cannot execute the workflow fixture');
set local role postgres;
select extensions.is(
  (select count(*) from rush.applications) +
  (select count(*) from rush.application_documents) +
  (select count(*) from storage.objects),
  (select value from rush_foundation_results where key='fixture_writes_before'),
  'denied workflow fixture invocation performs no writes'
);

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('denied_profile',(select count(*) from rush.profiles where id='10000000-0000-4000-8000-000000000002'::uuid));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='denied_profile'),0::bigint,'unrelated member cannot read a colleague profile');

update rush.profiles set active=false where id='10000000-0000-4000-8000-000000000001';
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('inactive_profile',(select count(*) from rush.profiles where id='10000000-0000-4000-8000-000000000002'::uuid));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='inactive_profile'),0::bigint,'inactive profile cannot read a colleague profile');
update rush.profiles set active=true where id='10000000-0000-4000-8000-000000000001';
update rush.rush_cycles set status='CLOSED' where id='10000000-0000-4000-8000-000000000011';

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.lives_ok($$select rush.create_cycle('pgTAP owner-created cycle')$$,'active owner can create a cycle');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
select extensions.throws_ok($$select rush.create_cycle('pgTAP member-denied cycle')$$,'42501','forbidden','non-owner cannot create a cycle');
select extensions.ok(exists(select 1 from rush.audit_events a join rush.rush_cycles c on c.id=a.cycle_id where c.name='pgTAP owner-created cycle' and a.actor_id='10000000-0000-4000-8000-000000000001'::uuid and a.action='CYCLE_CREATED' and a.resource='RushCycle' and a.resource_id=c.id), 'cycle creation retains actor-scoped audit behavior');
update rush.rush_cycles set status='CLOSED' where name='pgTAP owner-created cycle';
-- Audit follow-up (docs/audit/02-database-rls.md, Section 2 findings)
select extensions.ok(not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='resume_upload_locked'), 'dead resume_upload_locked function is dropped');
select extensions.ok(exists(select 1 from pg_indexes where schemaname='rush' and tablename='events' and indexname='events_cycle_id_idx'), 'events cycle_id index exists');
select extensions.ok(exists(select 1 from pg_indexes where schemaname='rush' and tablename='case_groups' and indexname='case_groups_cycle_id_idx'), 'case_groups cycle_id index exists');
select extensions.ok(exists(select 1 from pg_indexes where schemaname='rush' and tablename='application_documents' and indexname='application_documents_application_id_idx'), 'application_documents application_id index exists');
select extensions.ok(exists(select 1 from pg_indexes where schemaname='rush' and tablename='pnms' and indexname='pnms_uniqname_lower_idx' and indexdef like '%UNIQUE%'), 'applicant uniqnames are unique case-insensitively');
select extensions.ok(position('rush.actor_cycles_with_capability(''CANDIDATE_ACCESS''' in pg_get_expr((select polqual from pg_policy where polname='application_documents_internal_read' and polrelid='rush.application_documents'::regclass),'rush.application_documents'::regclass)) > 0 and position('m.role::text in' in pg_get_expr((select polqual from pg_policy where polname='application_documents_internal_read' and polrelid='rush.application_documents'::regclass),'rush.application_documents'::regclass)) = 0, 'application_documents internal read is capability-gated instead of a raw committee role check');
select extensions.ok(position('has_cycle_capability' in pg_get_expr((select polqual from pg_policy where polname='storage_resumes_internal_select' and polrelid='storage.objects'::regclass),'storage.objects'::regclass)) > 0 and position('m.role::text in' in pg_get_expr((select polqual from pg_policy where polname='storage_resumes_internal_select' and polrelid='storage.objects'::regclass),'storage.objects'::regclass)) = 0, 'storage resume internal select is capability-gated instead of a raw committee role check');

-- Reapplication. rush.is_applicant answers "have you ever applied", which is
-- the wrong question for routing: it pinned a rejected applicant to /applicant
-- while /apply redirected them back, so they could never apply again.
-- rush.can_start_application answers "is there an open cycle you have not
-- applied to yet". These assertions pin both behaviours.
set local role postgres;
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='can_start_application' and p.pronargs=0 and p.prosecdef and p.proconfig @> array['search_path=""']), 'reapplication eligibility function exists and is security definer with empty search path');

-- The portal allowlist gates every applicant write. Emptying it inside this
-- transaction opens the portal for the fixture; the rollback restores it.
delete from rush.application_portal_allowlist;

insert into auth.users(id,email,raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000004','pgtap-reapplicant@example.invalid','{}'::jsonb);

-- now() is fixed for the whole transaction, so every fixture cycle would share
-- a created_at and "newest open cycle" would be arbitrary. Set them explicitly.
insert into rush.rush_cycles(id,name,status,created_at) values
  ('10000000-0000-4000-8000-000000000013','pgTAP past cycle','CLOSED',now() - interval '1 year'),
  ('10000000-0000-4000-8000-000000000014','pgTAP reapply cycle','OPEN',now() + interval '1 day');
insert into rush.pnms(id,auth_user_id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000004','pgTAP Reapplicant','pgtap-reapplicant@example.invalid','pgtap-reapplicant@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('10000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000013','REJECTED',now() - interval '1 year');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('reapply_can_start',(select case when rush.can_start_application() then 1 else 0 end));
insert into rush_foundation_results values ('reapply_is_applicant',(select case when rush.is_applicant() then 1 else 0 end));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='reapply_can_start'),1::bigint,'a rejected applicant may start an application in a newly opened cycle');
select extensions.is((select value from rush_foundation_results where key='reapply_is_applicant'),1::bigint,'is_applicant stays true for the past cycle, so routing cannot use it alone');

insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('10000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000021','10000000-0000-4000-8000-000000000014','SUBMITTED',now());
set local role authenticated;
insert into rush_foundation_results values ('reapply_after_submit',(select case when rush.can_start_application() then 1 else 0 end));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='reapply_after_submit'),0::bigint,'applying in the open cycle closes the new-application route');

update rush.rush_cycles set status='CLOSED' where status='OPEN';
set local role authenticated;
insert into rush_foundation_results values ('reapply_no_open_cycle',(select case when rush.can_start_application() then 1 else 0 end));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='reapply_no_open_cycle'),0::bigint,'no open cycle means no new application route');

-- A high-weight criterion can satisfy the 75 percent weight gate by itself.
-- The independent observed-count rule must still reject that evaluation.
insert into rush.memberships(user_id,cycle_id,role) values
  ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000012','OWNER');
insert into rush.pnms(id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-000000000022','pgTAP Evidence Applicant','evidence@example.invalid','evidence@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000022','10000000-0000-4000-8000-000000000012','SUBMITTED',now());
insert into rush.rounds(id,cycle_id,kind,name,status,weight) values
  ('10000000-0000-4000-8000-000000000042','10000000-0000-4000-8000-000000000012','PGTAP_EVIDENCE','pgTAP evidence round','ACTIVE',100);
insert into rush.rubrics(id,round_id,version,minimum_observed_criteria) values
  ('10000000-0000-4000-8000-000000000052','10000000-0000-4000-8000-000000000042',1,2);
insert into rush.rubric_criteria(id,rubric_id,key,name,weight,required,position) values
  ('10000000-0000-4000-8000-000000000061','10000000-0000-4000-8000-000000000052','primary','Primary',80,true,0),
  ('10000000-0000-4000-8000-000000000062','10000000-0000-4000-8000-000000000052','second','Second',10,false,1),
  ('10000000-0000-4000-8000-000000000063','10000000-0000-4000-8000-000000000052','third','Third',10,false,2);
insert into rush.evaluation_assignments(id,round_id,application_id,evaluator_id) values
  ('10000000-0000-4000-8000-000000000071','10000000-0000-4000-8000-000000000042','10000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000001');
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok(
  $$select pg_temp.submit_evaluation_compat('10000000-0000-4000-8000-000000000071','[{"criterionId":"10000000-0000-4000-8000-000000000061","score":4},{"criterionId":"10000000-0000-4000-8000-000000000062","score":null},{"criterionId":"10000000-0000-4000-8000-000000000063","score":null}]'::jsonb,'Evidence')$$,
  '22023','required criteria or observation coverage missing',
  '80 percent weight does not bypass the explicit observed criterion minimum');
set local role postgres;
update rush.rubrics set minimum_observed_criteria=1 where id='10000000-0000-4000-8000-000000000052';
set local role authenticated;
select extensions.lives_ok(
  $$select rush.acknowledge_round_calibration('10000000-0000-4000-8000-000000000042','10000000-0000-4000-8000-000000000052')$$,
  'the assigned evaluator can acknowledge the active rubric before submitting');
select extensions.lives_ok(
  $$select pg_temp.submit_evaluation_compat('10000000-0000-4000-8000-000000000071','[{"criterionId":"10000000-0000-4000-8000-000000000061","score":4},{"criterionId":"10000000-0000-4000-8000-000000000062","score":null},{"criterionId":"10000000-0000-4000-8000-000000000063","score":null}]'::jsonb,'Evidence')$$,
  'the same ratings pass when the rubric explicitly requires one observation');
set local role postgres;


-- Application question editor. The prompts were previously only changeable by
-- writing a migration; these pin the write path's authorization, its ordering,
-- and its refusal to edit under a cohort that has started submitting.
set local role postgres;
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='set_application_questions' and p.prosecdef and p.proconfig @> array['search_path=""']), 'question writer exists and is security definer with empty search path');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='cycle_application_questions' and p.prosecdef and p.proconfig @> array['search_path=""']), 'question reader exists and is security definer with empty search path');

-- ...0002 is a plain MEMBER of cycle ...0011.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011','[]'::jsonb)$$,'42501','forbidden','a plain member cannot edit application questions');
select extensions.is(rush.cycle_application_questions('10000000-0000-4000-8000-000000000011'),'[]'::jsonb,'a plain member reads no questions back');

-- ...0001 is OWNER of cycle ...0011, which has no applications at all.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(
  pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011',
    '[{"key":"second_q","prompt":"Second prompt","inputType":"short_text","required":false},
      {"key":"first_q","prompt":"First prompt","inputType":"long_text","required":true}]'::jsonb),
  2,
  'an owner replaces the question set and the written count matches');
select extensions.is(
  rush.cycle_application_questions('10000000-0000-4000-8000-000000000011') -> 0 ->> 'key',
  'second_q',
  'questions read back in submitted order, not alphabetically');
select extensions.is(
  pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011',
    '[{"key":"second_q","prompt":"Second prompt","inputType":"long_text","required":false,"maxWords":250},
      {"key":"first_q","prompt":"First prompt","inputType":"long_text","required":true,"maxWords":300}]'::jsonb),
  2,
  'an owner can configure question-specific word limits');
select extensions.is(
  rush.cycle_application_questions('10000000-0000-4000-8000-000000000011') -> 0 ->> 'maxWords',
  '250',
  'question word limits read back with the ordered schema');
select extensions.throws_ok($$select pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011','[{"key":"Bad Key","prompt":"x"}]'::jsonb)$$,'22023','invalid question key','a malformed key is rejected');
select extensions.throws_ok($$select pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011','[{"key":"dup","prompt":"a"},{"key":"dup","prompt":"b"}]'::jsonb)$$,'23505','duplicate question key','duplicate keys are rejected');
select extensions.throws_ok($$select pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000011','[{"key":"bad_limit","prompt":"x","maxWords":0}]'::jsonb)$$,'22023','invalid question word limit','word limits must be positive');
set local role postgres;
select extensions.is(rush.response_word_count(E'  one\n two\tthree  '),3,'database word counting matches the application UI');
-- A trailing newline is trimmed, not counted: btrim's default trim set is the
-- space character only, so this once returned 4 and rejected an answer the
-- browser counter showed as exactly at the limit.
select extensions.is(rush.response_word_count(E'one two three\n'),3,'a trailing newline is not counted as a word');

insert into rush.pnms(id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-000000000024','Word Limit Applicant','word-limit@example.invalid','word-limit@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status) values
  ('10000000-0000-4000-8000-000000000035','10000000-0000-4000-8000-000000000024','10000000-0000-4000-8000-000000000011','DRAFT');
select extensions.throws_ok(
  $$insert into rush.application_responses(application_id,question_key,question_text,response_text)
    values('10000000-0000-4000-8000-000000000035','second_q','Second prompt',repeat('word ',251))$$,
  '22023','answer exceeds word limit for second_q',
  'the database rejects a response above its configured word limit');
insert into rush.application_responses(application_id,question_key,question_text,response_text)
values('10000000-0000-4000-8000-000000000035','second_q','Second prompt',repeat('word ',250));
select extensions.is(
  (select question_word_limit from rush.application_responses where application_id='10000000-0000-4000-8000-000000000035' and question_key='second_q'),
  250,
  'submitted responses snapshot the enforced word limit for reviewer display and exports');

-- Cycle ...0014 holds the SUBMITTED reapplication fixture above.
insert into rush.memberships(user_id,cycle_id,role) values
  ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000014','OWNER');
set local role authenticated;
select extensions.throws_ok($$select pg_temp.save_questions_fixture('10000000-0000-4000-8000-000000000014','[]'::jsonb)$$,'55000','applications already submitted','questions freeze once a cohort has submitted');
set local role postgres;


-- Rubric criteria editor. The version-bump rule is the important one: criteria
-- are referenced by criterion_ratings with no cascade, so a rubric that has
-- been scored against must never be edited in place.
set local role postgres;
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='set_rubric_criteria' and p.prosecdef and p.proconfig @> array['search_path=""']), 'rubric writer exists and is security definer with empty search path');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='cycle_rubrics' and p.prosecdef and p.proconfig @> array['search_path=""']), 'rubric reader exists and is security definer with empty search path');

insert into rush.rounds(id,cycle_id,kind,name,status,weight) values
  ('10000000-0000-4000-8000-000000000041','10000000-0000-4000-8000-000000000011','PGTAP_ROUND','pgTAP round','DRAFT',50);

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.set_rubric_criteria('10000000-0000-4000-8000-000000000041','[{"key":"a","name":"A","weight":10}]'::jsonb)$$,'42501','forbidden','a plain member cannot edit a rubric');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok($$select rush.set_rubric_criteria('10000000-0000-4000-8000-000000000041','[]'::jsonb)$$,'22023','a rubric needs at least one criterion','an empty rubric is rejected');
select extensions.throws_ok($$select rush.set_rubric_criteria('10000000-0000-4000-8000-000000000041','[{"key":"a","name":"A","weight":0}]'::jsonb)$$,'22023','invalid criterion weight','a zero weight is rejected');
select extensions.throws_ok($$select rush.set_rubric_criteria('10000000-0000-4000-8000-000000000041','[{"key":"a","name":"A","weight":10},{"key":"a","name":"B","weight":10}]'::jsonb)$$,'23505','duplicate criterion key','duplicate criterion keys are rejected');

select rush.set_rubric_criteria(
  '10000000-0000-4000-8000-000000000041',
  '[{"key":"clarity","name":"Clarity","description":"","weight":30,"required":true},
    {"key":"rigour","name":"Rigour","description":"","weight":20,"required":false}]'::jsonb);
set local role postgres;
insert into rush_foundation_results values ('rubric_first_version',
  (select max(b.version) from rush.rubrics b where b.round_id='10000000-0000-4000-8000-000000000041'));
select extensions.is((select value from rush_foundation_results where key='rubric_first_version'),1::bigint,'a round with no rubric gets version 1');
select extensions.is(
  (select count(*) from rush.rubric_criteria c join rush.rubrics b on b.id=c.rubric_id where b.round_id='10000000-0000-4000-8000-000000000041'),
  2::bigint,
  'editing in place replaces criteria rather than appending');

-- Re-saving with no evaluations against the rubric must stay on version 1.
set local role authenticated;
select rush.set_rubric_criteria(
  '10000000-0000-4000-8000-000000000041',
  '[{"key":"clarity","name":"Clarity again","description":"","weight":40,"required":true}]'::jsonb);
set local role postgres;
insert into rush_foundation_results values ('rubric_reedit_version',
  (select max(b.version) from rush.rubrics b where b.round_id='10000000-0000-4000-8000-000000000041'));
select extensions.is((select value from rush_foundation_results where key='rubric_reedit_version'),1::bigint,'an unscored rubric is edited in place, not versioned');

update rush.rounds set status='PUBLISHED' where id='10000000-0000-4000-8000-000000000041';
update rush.rounds set status='ACTIVE' where id='10000000-0000-4000-8000-000000000041';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.set_rubric_criteria('10000000-0000-4000-8000-000000000041','[{"key":"a","name":"A","weight":10}]'::jsonb)$$,
  '55000','round is already under way','a round under way has a fixed rubric');
set local role postgres;


-- Applicant withdrawal. WITHDRAWN was unreachable before this function: four
-- guards checked for it and nothing could set it.
set local role postgres;
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='withdraw_application' and p.prosecdef and p.proconfig @> array['search_path=""']), 'withdrawal function exists and is security definer with empty search path');

-- ...0002 does not own the reapplicant's application ...032.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.withdraw_application('10000000-0000-4000-8000-000000000032')$$,'42501','forbidden','one applicant cannot withdraw another applicant''s application');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.throws_ok($$select rush.withdraw_application('10000000-0000-4000-8000-000000000031')$$,'55000','application cannot be withdrawn','a rejected application cannot be withdrawn');
select extensions.ok(rush.withdraw_application('10000000-0000-4000-8000-000000000032'), 'the owner withdraws their submitted application');
set local role postgres;
select extensions.is((select status::text from rush.applications where id='10000000-0000-4000-8000-000000000032'),'WITHDRAWN','withdrawal reaches the previously unreachable status');
select extensions.ok(exists(select 1 from rush.audit_events where resource='Application' and resource_id='10000000-0000-4000-8000-000000000032' and action='APPLICATION_WITHDRAWN' and actor_id='10000000-0000-4000-8000-000000000004'::uuid), 'withdrawal is recorded in the audit log with the applicant as actor');
set local role authenticated;
select extensions.throws_ok($$select rush.withdraw_application('10000000-0000-4000-8000-000000000032')$$,'55000','application cannot be withdrawn','withdrawing twice is refused');
set local role postgres;


-- Cycle clone. The rule that matters is what it does not copy: no applicant
-- data may cross a cycle boundary.
set local role postgres;
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='clone_cycle' and p.prosecdef and p.proconfig @> array['search_path=""']), 'clone function exists and is security definer with empty search path');

-- ...0002 is a MEMBER, not an OWNER anywhere.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.clone_cycle('10000000-0000-4000-8000-000000000011','pgTAP member clone')$$,'42501','forbidden','a non-owner cannot clone a cycle');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok($$select rush.clone_cycle('10000000-0000-4000-8000-000000000011','pgTAP profile cycle')$$,'23505','cycle exists','a duplicate cycle name is rejected');
select rush.clone_cycle('10000000-0000-4000-8000-000000000011','pgTAP cloned cycle');
set local role postgres;
select extensions.is((select status::text from rush.rush_cycles where name='pgTAP cloned cycle'),'DRAFT','a cloned cycle starts as a draft');
select extensions.is(
  (select count(*) from rush.rounds r join rush.rush_cycles c on c.id=r.cycle_id where c.name='pgTAP cloned cycle'),
  (select count(*) from rush.rounds r where r.cycle_id='10000000-0000-4000-8000-000000000011'),
  'every round is carried across');
select extensions.is(
  (select count(*) from rush.rubric_criteria rc join rush.rubrics b on b.id=rc.rubric_id join rush.rounds r on r.id=b.round_id join rush.rush_cycles c on c.id=r.cycle_id where c.name='pgTAP cloned cycle'),
  1::bigint,
  'the edited rubric criteria come across, not the create_cycle defaults');
select extensions.is(
  (select max(b.version) from rush.rubrics b join rush.rounds r on r.id=b.round_id join rush.rush_cycles c on c.id=r.cycle_id where c.name='pgTAP cloned cycle'),
  1,
  'rubric versions restart at 1 in the new cycle');
select extensions.is(
  (select b.minimum_observed_criteria from rush.rubrics b join rush.rounds r on r.id=b.round_id join rush.rush_cycles c on c.id=r.cycle_id where c.name='pgTAP cloned cycle' and r.kind='PGTAP_ROUND'),
  (select b.minimum_observed_criteria from rush.rubrics b where b.round_id='10000000-0000-4000-8000-000000000041' order by b.version desc limit 1),
  'the cloned rubric keeps its explicit observation minimum');
select extensions.is(
  (select count(*) from rush.application_questions q join rush.rush_cycles c on c.id=q.cycle_id where c.name='pgTAP cloned cycle'),
  (select count(*) from rush.application_questions q where q.cycle_id='10000000-0000-4000-8000-000000000011'),
  'the edited application questions come across');
select extensions.is(
  (select q.word_limit from rush.application_questions q join rush.rush_cycles c on c.id=q.cycle_id where c.name='pgTAP cloned cycle' and q.key='second_q'),
  250,
  'cloned application questions keep their enforced word limits');
select extensions.is(
  (select count(*) from rush.applications a join rush.rush_cycles c on c.id=a.cycle_id where c.name='pgTAP cloned cycle'),
  0::bigint,
  'no applicant data crosses a cycle boundary');
select extensions.ok(
  exists(select 1 from rush.memberships m join rush.rush_cycles c on c.id=m.cycle_id where c.name='pgTAP cloned cycle' and m.user_id='10000000-0000-4000-8000-000000000002'::uuid),
  'the roster is carried across');


-- Member profiles and the directory. The directory must be scoped to a cycle
-- the caller actually belongs to, and must not leak contact details.
set local role postgres;
select extensions.has_column('rush','profiles','position_title','profiles carry an org position');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='update_my_profile' and p.prosecdef and p.proconfig @> array['search_path=""']), 'profile writer exists and is security definer with empty search path');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='cycle_directory' and p.prosecdef and p.proconfig @> array['search_path=""']), 'directory reader exists and is security definer with empty search path');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.ok(rush.update_my_profile('pgTAP Member','Winter 2027','Industrial Engineering','Engagement lead','Short bio.'), 'a member updates their own profile');
select extensions.throws_ok($$select rush.update_my_profile('','','','','')$$,'22023','invalid display name','a blank display name is rejected');
set local role postgres;
select extensions.is((select position_title from rush.profiles where id='10000000-0000-4000-8000-000000000002'),'Engagement lead','the profile write lands on the caller''s own row');

set local role authenticated;
select extensions.ok(
  jsonb_array_length(rush.cycle_directory('10000000-0000-4000-8000-000000000011')) > 0,
  'a member of the cycle reads its directory');
select extensions.ok(
  not (rush.cycle_directory('10000000-0000-4000-8000-000000000011')::text like '%@%'),
  'the directory carries no email addresses');
-- ...0003 belongs to cycle ...0012 only.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}';
select extensions.is(rush.cycle_directory('10000000-0000-4000-8000-000000000011'),'[]'::jsonb,'an outsider reads an empty directory');
set local role postgres;


-- Message log. The point of the log is that a failed send is recorded, so that
-- is what the assertions pin, alongside who may write one.
set local role postgres;
select extensions.has_table('rush','messages','message log table exists');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='log_message' and p.prosecdef and p.proconfig @> array['search_path=""']), 'message logger exists and is security definer with empty search path');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='release_ready_decisions' and p.prosecdef and p.proconfig @> array['search_path=""']), 'batch release exists and is security definer with empty search path');
select extensions.ok((select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='messages'), 'message log has row level security enabled and forced');

-- ...0002 is a plain member of ...0011 and has no role on ...0014, which owns
-- application ...032.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.log_message('10000000-0000-4000-8000-000000000032','TEST','a@example.invalid','Subject',true)$$,'42501','forbidden','an unrelated member cannot log a message against an application');

-- The applicant may log their own intake confirmation.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.ok(rush.log_message('10000000-0000-4000-8000-000000000032','APPLICATION_RECEIVED','pgtap-reapplicant@example.invalid','We received your MECG application',false) is not null, 'the applicant logs their own confirmation');
set local role postgres;
select extensions.is(
  (select delivered from rush.messages where application_id='10000000-0000-4000-8000-000000000032' order by created_at desc limit 1),
  false,
  'a failed send is recorded rather than dropped');
select extensions.is(
  (select cycle_id from rush.messages where application_id='10000000-0000-4000-8000-000000000032' order by created_at desc limit 1),
  '10000000-0000-4000-8000-000000000014',
  'the log takes its cycle from the application, not from the caller');

-- ...0001 owns ...0014 but is not PANEL there, so batch release is refused.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.release_ready_decisions('10000000-0000-4000-8000-000000000011')$$,'42501','panel role required','a non-panel member cannot batch release');
set local role postgres;


-- Offer deadlines. Expiry is enforced in respond_to_offer rather than in the
-- UI, so a page left open overnight cannot accept an offer that has lapsed.
set local role postgres;
select extensions.has_column('rush','applications','offer_expires_at','applications carry an offer deadline');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='set_offer_deadline' and p.prosecdef and p.proconfig @> array['search_path=""']), 'deadline setter exists and is security definer with empty search path');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.set_offer_deadline(text,timestamptz)'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.set_offer_deadline(text,timestamptz)'::regprocedure)) = 0, 'deadline setter uses provider-neutral identity');
select extensions.ok(position('offer expired' in pg_get_functiondef('rush.respond_to_offer(text,boolean)'::regprocedure)) > 0, 'respond_to_offer enforces the deadline itself');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.set_offer_deadline('10000000-0000-4000-8000-000000000031', now() + interval '7 days')$$,'42501','panel role required','a non-panel member cannot set an offer deadline');
set local role postgres;

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.set_offer_deadline('10000000-0000-4000-8000-000000000032', now() + interval '7 days')$$,'55000','active offer decision required','an owner cannot add an offer deadline without an active offer decision');
set local role postgres;
insert into rush.decisions(id,cycle_id,application_id,outcome,status,reason,created_by_id)
values('10000000-0000-4000-8000-000000000041','10000000-0000-4000-8000-000000000014','10000000-0000-4000-8000-000000000032','OFFER','LOCKED','pgTAP offer','10000000-0000-4000-8000-000000000001');
update rush.applications set status='OFFERED' where id='10000000-0000-4000-8000-000000000032';
set local role authenticated;
select extensions.ok(rush.set_offer_deadline('10000000-0000-4000-8000-000000000032', now() + interval '7 days'),'an owner sets a deadline on an active locked offer');
set local role postgres;


-- Projects and staffing. The assertion that matters is that a project is
-- private until somebody deliberately publishes it.
set local role postgres;
select extensions.has_table('rush','projects','projects table exists');
select extensions.has_table('rush','project_members','project staffing table exists');
select extensions.ok((select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='projects'), 'projects has row level security enabled and forced');

insert into rush.projects (slug, title) values ('pgtap-project','pgTAP project');
select extensions.is((select is_public from rush.projects where slug='pgtap-project'), false, 'a project is private until it is deliberately published');
select extensions.is(rush.public_projects(), '[]'::jsonb, 'a private project is invisible to the public site');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.upsert_project('{"slug":"member-project","title":"Nope"}'::jsonb)$$,'42501','forbidden','a plain member cannot create a project');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.throws_ok($$select rush.upsert_project('{"slug":"Bad Slug","title":"Nope"}'::jsonb)$$,'22023','invalid project slug','a malformed slug is rejected');
select extensions.ok(rush.upsert_project('{"slug":"pgtap-project","title":"pgTAP project","isPublic":true}'::jsonb) is not null, 'an owner publishes a project');
set local role postgres;
select extensions.is(jsonb_array_length(rush.public_projects()), 1, 'a published project reaches the public site');
select extensions.is(rush.public_projects() -> 0 ->> 'slug', 'pgtap-project', 'the public payload carries the slug');

set local role authenticated;
select extensions.throws_ok(
  $$select rush.set_project_staffing((select id from rush.projects where slug='pgtap-project'), '[{"userId":"10000000-0000-4000-8000-0000000000ff"}]'::jsonb)$$,
  'P0002','unknown member','staffing an unknown member is an error rather than a silent skip');
set local role postgres;


-- Reminders. The idempotency guard is the point: an hourly job must not send
-- the same nudge every hour.
set local role postgres;
select extensions.has_table('rush','reminders_sent','reminder bookkeeping table exists');
select extensions.ok((select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='reminders_sent'), 'reminder table has row level security enabled and forced');
select extensions.ok(not exists(select 1 from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='reminders_sent'), 'reminder table has no policies, so only service_role reaches it');
select extensions.ok(position('reminders_sent' in pg_get_functiondef('rush.pending_reminders()'::regprocedure)) > 0, 'pending_reminders excludes anyone already reminded');
select extensions.ok(position('on conflict on constraint reminders_sent_kind_subject_id_recipient_id_key' in pg_get_functiondef('rush.claim_reminder(text,text,uuid)'::regprocedure)) > 0, 'reminder idempotency uses an unambiguous conflict target');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='claim_reminder' and p.prosecdef and p.proconfig @> array['search_path=""']), 'claim_reminder exists and is security definer with empty search path');
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='release_reminder' and p.prosecdef and p.proconfig @> array['search_path=""']), 'release_reminder exists and is security definer with empty search path');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.claim_reminder('EVALUATION_DUE','x','10000000-0000-4000-8000-000000000001'::uuid)$$,'42501','permission denied for function claim_reminder','an authenticated caller cannot claim a reminder');
select extensions.throws_ok($$select rush.release_reminder('EVALUATION_DUE','x','10000000-0000-4000-8000-000000000001'::uuid)$$,'42501','permission denied for function release_reminder','an authenticated caller cannot release a reminder');
select extensions.throws_ok($$select rush.pending_reminders()$$,'42501','permission denied for function pending_reminders','an authenticated caller cannot read pending reminders');
set local role postgres;
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"sub":"10000000-0000-4000-8000-000000000001","role":"service_role"}';
set local role service_role;
-- Two overlapping cron runs, in order. Only the first may send.
select extensions.ok(rush.claim_reminder('EVALUATION_DUE','pgtap-round','10000000-0000-4000-8000-000000000001'::uuid), 'the first run claims the reminder');
select extensions.ok(not rush.claim_reminder('EVALUATION_DUE','pgtap-round','10000000-0000-4000-8000-000000000001'::uuid), 'a second run loses the claim and must not send');
set local role postgres;
select extensions.is((select count(*) from rush.reminders_sent where kind='EVALUATION_DUE' and subject_id='pgtap-round' and recipient_id='10000000-0000-4000-8000-000000000001'::uuid),1::bigint,'recording the same reminder twice stays idempotent');
set local role service_role;
select rush.release_reminder('EVALUATION_DUE','pgtap-round','10000000-0000-4000-8000-000000000001'::uuid);
select extensions.ok(rush.claim_reminder('EVALUATION_DUE','pgtap-round','10000000-0000-4000-8000-000000000001'::uuid), 'releasing a failed send lets the next run claim it again');
set local role postgres;


-- Policy decisions. Each of these encodes a rule that was previously left to
-- convention, so the assertions are the record of what was decided.
set local role postgres;

-- Declining an offer does not bar a later application. can_start_application
-- asks only whether the caller has a row in the open cycle.
select extensions.ok(position('offer_response' in pg_get_functiondef('rush.can_start_application()'::regprocedure)) = 0, 'declining an offer does not bar a later application');

-- Resume replacement is allowed until review starts, not until submission.
select extensions.ok(position('SUBMITTED' in pg_get_functiondef('rush.begin_resume_upload(text,integer)'::regprocedure)) > 0, 'a submitted applicant may still upload a replacement resume');
select extensions.ok(position('screening_packets' in pg_get_functiondef('rush.begin_resume_upload(text,integer)'::regprocedure)) > 0, 'replacement stops once a screening packet exists');
select extensions.ok(position('screening_packets' in pg_get_functiondef('rush.attach_ready_resume()'::regprocedure)) > 0, 'attaching a replacement stops once a screening packet exists');
select extensions.ok(position('attached_path is not null then return attached_path' in lower(pg_get_functiondef('rush.attach_ready_resume()'::regprocedure))) > 0, 'retrying resume attachment returns the current attachment without another replacement');

-- Retention anonymises rather than deletes, so the audit trail survives.
select extensions.ok(exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='rush' and p.proname='anonymize_archived_applicants' and p.prosecdef and p.proconfig @> array['search_path=""']), 'retention function exists and is security definer with empty search path');
select extensions.ok(position('delete from rush.pnms' in pg_get_functiondef('rush.anonymize_archived_applicants()'::regprocedure)) = 0, 'retention never removes an applicant row, so decisions stay reconstructable');
select extensions.ok(position('with stale_pnms as materialized' in pg_get_functiondef('rush.anonymize_archived_applicants()'::regprocedure)) > 0 and position('temporary table stale_pnms' in pg_get_functiondef('rush.anonymize_archived_applicants()'::regprocedure)) = 0, 'retention uses one analyzable candidate CTE for every write');
select extensions.ok(
  not exists(select 1 from cron.job where jobname = 'anonymize-archived-applicants')
    and not has_function_privilege('service_role','rush.anonymize_archived_applicants()','EXECUTE'),
  'unapproved retention is neither scheduled nor executable');

set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok($$select rush.anonymize_archived_applicants()$$,'42501','permission denied for function anonymize_archived_applicants','an authenticated caller cannot run retention');
set local role postgres;
-- The implementation remains covered while its production grant is held. This
-- transaction-local grant rolls back with the test suite.
grant execute on function rush.anonymize_archived_applicants() to service_role;
insert into rush.rush_cycles(id,name,status,updated_at) values
  ('10000000-0000-4000-8000-000000000015','pgTAP expired archive','ARCHIVED',now() - interval '3 years');
insert into rush.pnms(id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-000000000023','Retention Applicant','retention@example.invalid','retention@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at,draft_payload) values
  ('10000000-0000-4000-8000-000000000034','10000000-0000-4000-8000-000000000023','10000000-0000-4000-8000-000000000015','REJECTED',now() - interval '3 years','{"private":"draft"}'::jsonb);
insert into rush.application_responses(application_id,question_key,question_text,response_text) values
  ('10000000-0000-4000-8000-000000000034','retention','Private question','Private answer');
set local "request.jwt.claims" = '{"role":"service_role"}';
set local role service_role;
insert into rush_foundation_results values ('retention_count',rush.anonymize_archived_applicants());
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='retention_count'),1::bigint,'retention anonymizes the eligible archived applicant');
select extensions.is((select name from rush.pnms where id='10000000-0000-4000-8000-000000000023'),'Redacted applicant','retention removes the applicant identity');
select extensions.is((select count(*) from rush.application_responses where application_id='10000000-0000-4000-8000-000000000034'),0::bigint,'retention removes the applicant free-text responses');

-- Prior-cycle history is board-only. ...0004 is an applicant, not staff.
set local "request.jwt.claim.sub" = '10000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
select extensions.is(rush.applicant_prior_cycles('10000000-0000-4000-8000-000000000032'),'[]'::jsonb,'an applicant cannot read prior-cycle history through the board function');
set local role postgres;

-- Provider-neutral identities preserve UUID domain principals without trusting
-- a bare subject or allowing webhook races to re-key imported users.
select extensions.has_table('rush','auth_identities','external identity map exists');
select extensions.has_table('rush','auth_migration_ledger','auth migration ledger exists');
select extensions.has_function('rush','actor_id',array[]::text[],'provider-neutral actor helper exists');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.set_application_questions(text,jsonb)'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.set_application_questions(text,jsonb)'::regprocedure)) = 0, 'application question writes use provider-neutral identity');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.intake_schema()'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.intake_schema()'::regprocedure)) = 0, 'application intake uses provider-neutral identity');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.submit_application(text,text,text,text,text,text,text,text,jsonb,boolean,text,text,text,text)'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.submit_application(text,text,text,text,text,text,text,text,jsonb,boolean,text,text,text,text)'::regprocedure)) = 0, 'application submission uses provider-neutral identity');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.clone_cycle(text,text)'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.clone_cycle(text,text)'::regprocedure)) = 0, 'cycle cloning uses provider-neutral identity');
select extensions.ok(position('rush.actor_id()' in pg_get_functiondef('rush.set_cycle_application_window(text,timestamptz,timestamptz)'::regprocedure)) > 0 and position('auth.uid()' in pg_get_functiondef('rush.set_cycle_application_window(text,timestamptz,timestamptz)'::regprocedure)) = 0, 'application window writes use provider-neutral identity');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
set local role authenticated;
select extensions.is(rush.actor_id(),'10000000-0000-4000-8000-000000000001'::uuid,'legacy issuer and subject resolve to the stable profile UUID');
set local "request.jwt.claims" = '{"iss":"https://unknown.example","sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select extensions.is(rush.actor_id(),null::uuid,'an unrecognized issuer cannot reuse a known UUID subject');
set local "request.jwt.claims" = '{"role":"service_role"}';
set local role service_role;
select extensions.ok(rush.ensure_external_identity('https://clerk.test/','user_new','new-clerk@example.invalid','New Clerk User') is not null,'service provisioning creates a new mapped profile atomically');
select extensions.is(
  rush.ensure_external_identity('https://clerk.test','user_new','new-clerk@example.invalid','New Clerk User'),
  (select app_user_id from rush.auth_identities where issuer='https://clerk.test' and subject='user_new'),
  'external identity provisioning is idempotent');
select extensions.ok(rush.prepare_auth_migration('10000000-0000-4000-8000-000000000003','pgtap-profile-outsider@example.invalid'),'existing identity migration is explicitly prepared');
select extensions.is(
  rush.ensure_external_identity('https://clerk.test','user_imported','pgtap-profile-outsider@example.invalid','Imported User','10000000-0000-4000-8000-000000000003'),
  '10000000-0000-4000-8000-000000000003'::uuid,
  'prepared imports retain their existing domain UUID');
select extensions.ok(rush.disable_external_identity('https://clerk.test','user_new'),'external identity deletion revokes only the provider mapping');
-- The membership allowlist decides who becomes Board on the strength of an
-- email address, so it must stay unreachable except through service_role and
-- must never be able to mint an owner.
select extensions.has_table('rush','membership_allowlist','membership allowlist table exists');
select extensions.ok((select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='membership_allowlist') and not exists(select 1 from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='rush' and c.relname='membership_allowlist'), 'membership allowlist forces row level security and has no policies, so only service_role reaches it');
select extensions.has_function('rush','claim_membership_allowlist',array['uuid','text'],'allowlist claim function exists');
select extensions.ok(has_function_privilege('service_role','rush.claim_membership_allowlist(uuid,text)','EXECUTE') and not has_function_privilege('authenticated','rush.claim_membership_allowlist(uuid,text)','EXECUTE') and not has_function_privilege('anon','rush.claim_membership_allowlist(uuid,text)','EXECUTE'), 'the allowlist claim is service-role only');
select extensions.ok(position('claim_membership_allowlist' in pg_get_functiondef('rush.ensure_external_identity(text,text,text,text,uuid)'::regprocedure)) > 0, 'first sign-in claims the allowlist entry instead of stranding a new user with no membership');
set local role postgres;
select extensions.throws_ok(
  $$insert into rush.membership_allowlist(email,role) values('owner-by-email@example.invalid','OWNER')$$,
  '23514',null,'an allowlist row can never grant ownership');
set local role service_role;
select extensions.has_table('rush','clerk_webhook_events','Clerk webhook delivery ledger exists');
select extensions.has_table('rush','clerk_webhook_identity_state','Clerk webhook ordering cursor exists');
select extensions.has_function('rush','reconcile_clerk_webhook',array['text','text','text','text','timestamptz','text','text','uuid'],'atomic Clerk webhook reconciler exists');
select extensions.ok(
  has_function_privilege('service_role','rush.reconcile_clerk_webhook(text,text,text,text,timestamptz,text,text,uuid)','EXECUTE')
    and not has_function_privilege('authenticated','rush.reconcile_clerk_webhook(text,text,text,text,timestamptz,text,text,uuid)','EXECUTE')
    and not has_function_privilege('anon','rush.reconcile_clerk_webhook(text,text,text,text,timestamptz,text,text,uuid)','EXECUTE'),
  'only the service role can reconcile Clerk webhooks');
select extensions.is(
  rush.reconcile_clerk_webhook('evt-created','user.created','https://clerk.test','user_ordered','2026-09-02T20:00:00Z','ordered@example.invalid','Ordered User'),
  'APPLIED','a first Clerk event provisions the identity');
select extensions.is(
  rush.reconcile_clerk_webhook('evt-created','user.created','https://clerk.test','user_ordered','2026-09-02T20:00:00Z','ordered@example.invalid','Ordered User'),
  'DUPLICATE','a retried Clerk delivery is idempotent');
select extensions.is(
  rush.reconcile_clerk_webhook('evt-deleted','user.deleted','https://clerk.test','user_ordered','2026-09-02T20:02:00Z'),
  'APPLIED','a newer Clerk deletion is applied');
select extensions.is(
  rush.reconcile_clerk_webhook('evt-stale-update','user.updated','https://clerk.test','user_ordered','2026-09-02T20:01:00Z','ordered@example.invalid','Stale Name'),
  'STALE','an older Clerk update is rejected after deletion');
select extensions.ok(
  (select disabled_at is not null from rush.auth_identities where issuer='https://clerk.test' and subject='user_ordered'),
  'a stale Clerk update cannot reactivate a deleted identity');
set local role postgres;
select extensions.ok(not exists(
  select 1 from pg_constraint c
  join pg_class t on t.oid=c.conrelid
  join pg_namespace n on n.oid=t.relnamespace
  where c.contype='f' and n.nspname='rush' and c.confrelid='auth.users'::regclass
),'Rush domain foreign keys no longer depend on auth.users');

-- Resume access uses the same role matrix at the RPC boundary as the Board
-- dossier. Hash panel membership alone never reveals candidate materials.
set local role postgres;
update rush.rush_cycles set status='CLOSED' where status in ('DRAFT','OPEN','IN_PROCESS','DECISION_LOCK');
insert into auth.users(id,email,raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000051','resume-owner@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000052','resume-panel@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000053','resume-committee@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000054','resume-member@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-000000000055','resume-applicant@example.invalid','{}'::jsonb);
insert into rush.rush_cycles(id,name,status) values
  ('10000000-0000-4000-8000-000000000059','pgTAP resume access cycle','OPEN');
insert into rush.memberships(user_id,cycle_id,role) values
  ('10000000-0000-4000-8000-000000000051','10000000-0000-4000-8000-000000000059','OWNER'),
  ('10000000-0000-4000-8000-000000000052','10000000-0000-4000-8000-000000000059','PANEL'),
  ('10000000-0000-4000-8000-000000000053','10000000-0000-4000-8000-000000000059','RECRUITMENT_COMMITTEE'),
  ('10000000-0000-4000-8000-000000000054','10000000-0000-4000-8000-000000000059','MEMBER');
insert into rush.pnms(id,auth_user_id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-000000000056','10000000-0000-4000-8000-000000000055','Resume Applicant','resume-applicant@example.invalid','resume-applicant@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('10000000-0000-4000-8000-000000000057','10000000-0000-4000-8000-000000000056','10000000-0000-4000-8000-000000000059','SUBMITTED',now());
insert into rush.application_documents(
  id,application_id,owner_user_id,cycle_id,object_path,original_filename,
  declared_size,verified_size,sha256,page_count,status,ready_at
) values (
  '10000000-0000-4000-8000-000000000058','10000000-0000-4000-8000-000000000057',
  '10000000-0000-4000-8000-000000000055','10000000-0000-4000-8000-000000000059',
  '10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000058.pdf',
  'resume.pdf',100,100,repeat('0',64),1,'READY',now()
);
update rush.applications
set resume_storage_path='10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000058.pdf'
where id='10000000-0000-4000-8000-000000000057';

-- Failed and superseded attempts remain useful abuse evidence for a day, but
-- cannot strand an applicant for the rest of the recruitment cycle.
insert into rush.application_documents(
  id,application_id,owner_user_id,cycle_id,object_path,original_filename,
  declared_size,status,created_at
)
select
  gen_random_uuid()::text,
  '10000000-0000-4000-8000-000000000057',
  '10000000-0000-4000-8000-000000000055',
  '10000000-0000-4000-8000-000000000059',
  '10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/' || gen_random_uuid()::text || '.pdf',
  'failed-resume.pdf', 100,
  case when attempt % 2 = 0 then 'REJECTED' else 'SUPERSEDED' end,
  now() - interval '2 days'
from generate_series(1,20) attempts(attempt);

insert into rush.notification_outbox(
  cycle_id, application_id, recipient, template_key, template_version, idempotency_key
) values (
  '10000000-0000-4000-8000-000000000059','10000000-0000-4000-8000-000000000057',
  'resume-applicant@example.invalid','APPLICATION_RECEIVED',1,
  'application-received:10000000-0000-4000-8000-000000000057'
);
select extensions.is(
  (select count(*) from rush.notification_outbox where application_id='10000000-0000-4000-8000-000000000057' and template_key='APPLICATION_RECEIVED'),
  1::bigint,
  'application receipt uniqueness preserves one durable obligation'
);

set local "request.jwt.claim.role" = 'service_role';
set local "request.jwt.claims" = '{"role":"service_role"}';
set local role service_role;
select extensions.is(
  (select rush.claim_notification(id)->>'templateKey' from rush.notification_outbox where application_id='10000000-0000-4000-8000-000000000057' and template_key='APPLICATION_RECEIVED'),
  'APPLICATION_RECEIVED',
  'the existing notification worker can claim an application receipt'
);

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000051","role":"authenticated"}';
set local "request.jwt.claim.role" = 'authenticated';
set local role authenticated;
select extensions.is(
  rush.authorize_resume_access('10000000-0000-4000-8000-000000000057'),
  '10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000058.pdf',
  'an owner can open an attached resume'
);

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000052","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.authorize_resume_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','a panel-only member cannot open a resume'
);

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000053","role":"authenticated"}';
select extensions.is(
  rush.authorize_resume_access('10000000-0000-4000-8000-000000000057'),
  '10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000058.pdf',
  'an active-cycle recruitment committee member can open a resume'
);

set local role postgres;
update rush.profiles set active=false where id='10000000-0000-4000-8000-000000000053';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.authorize_resume_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','an inactive profile cannot open a resume'
);
set local role postgres;
update rush.profiles set active=true where id='10000000-0000-4000-8000-000000000053';
set local role authenticated;

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000054","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.authorize_resume_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','a regular member cannot open a resume'
);


-- Applicant headshots. A face is candidate material, so it must obey exactly
-- the rules the resume already obeys: capability, recusal, and blindness.
-- Claims are still the regular member from the test above; this block needs the
-- owner, or the not-found case is masked by the forbidden case.
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000051","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.authorize_headshot_access('10000000-0000-4000-8000-000000000057')$$,
  'P0002','headshot not found','an application with no headshot reports not found, not forbidden'
);

set local role postgres;
update rush.applications set headshot_storage_path='10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000060.webp' where id='10000000-0000-4000-8000-000000000057';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000051","role":"authenticated"}';
set local role authenticated;
select extensions.is(
  (select rush.authorize_headshot_access('10000000-0000-4000-8000-000000000057')), '10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000060.webp',
  'an owner with candidate access gets the headshot path'
);

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000052","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.authorize_headshot_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','a panel-only reviewer cannot see a face: Hash review stays blind'
);

set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000054","role":"authenticated"}';
select extensions.throws_ok(
  $$select rush.authorize_headshot_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','a regular member cannot open a headshot'
);

select extensions.throws_ok(
  $$select rush.attach_headshot('10000000-0000-4000-8000-000000000051/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000061.webp')$$,
  '22023','invalid headshot path','attach refuses a path that is not the caller own prefix'
);

set local role postgres;
select extensions.lives_ok(
  $$update rush.applications set headshot_storage_path='10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000062.jpg' where id='10000000-0000-4000-8000-000000000057'$$,
  'a JPEG fallback path satisfies the column constraint'
);
select extensions.throws_ok(
  $$update rush.applications set headshot_storage_path='10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/evil.exe' where id='10000000-0000-4000-8000-000000000057'$$,
  '23514',null,'the column constraint still refuses any other extension'
);
set local role authenticated;

-- begin_headshot_upload and attach_headshot sit on the applicant's critical
-- path: if either wrongly refuses, the applicant cannot submit at all. These
-- pin the gates that decide that.
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000055","role":"authenticated"}';
select extensions.lives_ok(
  $$select rush.begin_resume_upload('replacement.pdf',100)$$,
  'old rejected and superseded resumes do not consume the cycle quota forever'
);
select extensions.is(
  rush.my_application_submission_status()->>'applicationId',
  '10000000-0000-4000-8000-000000000057',
  'an applicant can reconcile an ambiguous submit response'
);
select extensions.throws_ok(
  $$select rush.begin_headshot_upload('png')$$,
  '22023','invalid photo format','only the two formats the browser can encode are accepted'
);
select extensions.throws_ok(
  $$select rush.begin_headshot_upload(null)$$,
  '22023','invalid photo format','a null format is refused rather than minting a pathless object'
);
select extensions.ok(
  (rush.begin_headshot_upload('jpg')->>'path') like '%.jpg',
  'a browser without WebP encoding still gets a usable upload path'
);
select extensions.ok(
  (rush.begin_headshot_upload('webp')->>'path') like ('10000000-0000-4000-8000-000000000055/%' || '.webp'),
  'the minted path is owned by the caller and defaults to webp'
);
select extensions.throws_ok(
  $$select rush.attach_headshot('10000000-0000-4000-8000-000000000055/10000000-0000-4000-8000-000000000059/10000000-0000-4000-8000-000000000063.webp')$$,
  'P0002','headshot upload not found','attach refuses a path whose object was never uploaded'
);

set local role postgres;
insert into rush.conflict_declarations(application_id,declarer_id,reason) values
  ('10000000-0000-4000-8000-000000000057','10000000-0000-4000-8000-000000000051','pgTAP resume conflict');
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000051","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.authorize_resume_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','a conflicted owner cannot open a resume'
);

set local role postgres;
update rush.rush_cycles set status='CLOSED' where id='10000000-0000-4000-8000-000000000059';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-000000000053","role":"authenticated"}';
set local role authenticated;
select extensions.throws_ok(
  $$select rush.authorize_resume_access('10000000-0000-4000-8000-000000000057')$$,
  '42501','forbidden','recruitment committee resume access ends when the cycle closes'
);
set local role postgres;


-- RLS behaviour, not policy text. hash_votes_read_own is the secret ballot and
-- decisions_read_owner_or_panel is the unreleased-outcome gate. Until now both
-- were pinned only by their SQL, so a rewrite to using (true) would have passed.
set local role postgres;
insert into auth.users(id,email,raw_user_meta_data) values
  ('10000000-0000-4000-8000-0000000000a1','rls-voter-a@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-0000000000a2','rls-voter-b@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-0000000000a3','rls-panel@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-0000000000a4','rls-conflicted-owner@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-0000000000a5','rls-applicant@example.invalid','{}'::jsonb),
  ('10000000-0000-4000-8000-0000000000a6','rls-bystander@example.invalid','{}'::jsonb);
-- CLOSED keeps the single-non-terminal-cycle index satisfied; neither policy
-- reads cycle status.
insert into rush.rush_cycles(id,name,status) values
  ('10000000-0000-4000-8000-0000000000a9','pgTAP RLS behaviour cycle','CLOSED');
insert into rush.memberships(user_id,cycle_id,role) values
  ('10000000-0000-4000-8000-0000000000a1','10000000-0000-4000-8000-0000000000a9','MEMBER'),
  ('10000000-0000-4000-8000-0000000000a2','10000000-0000-4000-8000-0000000000a9','MEMBER'),
  ('10000000-0000-4000-8000-0000000000a3','10000000-0000-4000-8000-0000000000a9','PANEL'),
  ('10000000-0000-4000-8000-0000000000a4','10000000-0000-4000-8000-0000000000a9','OWNER'),
  ('10000000-0000-4000-8000-0000000000a6','10000000-0000-4000-8000-0000000000a9','MEMBER');
insert into rush.pnms(id,auth_user_id,name,contact,normalized_contact) values
  ('10000000-0000-4000-8000-0000000000b1','10000000-0000-4000-8000-0000000000a5','RLS Applicant','rls-applicant@example.invalid','rls-applicant@example.invalid');
insert into rush.applications(id,pnm_id,cycle_id,status,submitted_at) values
  ('10000000-0000-4000-8000-0000000000b3','10000000-0000-4000-8000-0000000000b1','10000000-0000-4000-8000-0000000000a9','SUBMITTED',now());
insert into rush.hash_votes(cycle_id,application_id,voter_id,vote) values
  ('10000000-0000-4000-8000-0000000000a9','10000000-0000-4000-8000-0000000000b3','10000000-0000-4000-8000-0000000000a1','YES'),
  ('10000000-0000-4000-8000-0000000000a9','10000000-0000-4000-8000-0000000000b3','10000000-0000-4000-8000-0000000000a2','NO');
insert into rush.conflict_declarations(application_id,declarer_id,reason) values
  ('10000000-0000-4000-8000-0000000000b3','10000000-0000-4000-8000-0000000000a4','pgTAP RLS conflict');
insert into rush.decisions(id,cycle_id,application_id,outcome,status,reason,created_by_id) values
  ('10000000-0000-4000-8000-0000000000b5','10000000-0000-4000-8000-0000000000a9','10000000-0000-4000-8000-0000000000b3','OFFER','LOCKED','pgTAP unreleased decision','10000000-0000-4000-8000-0000000000a3');
select extensions.is((select count(*) from rush.hash_votes where cycle_id='10000000-0000-4000-8000-0000000000a9'),2::bigint,'the ballot fixture holds one vote from each of two members');

-- hash_votes_read_own: voter_id = rush.actor_id(), and nothing else.
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('hash_votes_own',(select count(*) from rush.hash_votes where cycle_id='10000000-0000-4000-8000-0000000000a9'));
insert into rush_foundation_results values ('hash_votes_other',(select count(*) from rush.hash_votes where voter_id='10000000-0000-4000-8000-0000000000a2'::uuid));
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a4","role":"authenticated"}';
insert into rush_foundation_results values ('hash_votes_owner_role',(select count(*) from rush.hash_votes where cycle_id='10000000-0000-4000-8000-0000000000a9'));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='hash_votes_own'),1::bigint,'a member reads exactly their own hash vote');
select extensions.is((select value from rush_foundation_results where key='hash_votes_other'),0::bigint,'a member cannot read another member''s hash vote');
select extensions.is((select value from rush_foundation_results where key='hash_votes_owner_role'),0::bigint,'the cycle owner reads no individual ballots: the vote is secret from the board too');

-- decisions_read_owner_or_panel: (RELEASED and owns_application) or
-- (PANEL/OWNER and no declared conflict).
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('decision_locked_applicant',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a3","role":"authenticated"}';
insert into rush_foundation_results values ('decision_locked_panel',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
insert into rush_foundation_results values ('decision_locked_bystander',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a4","role":"authenticated"}';
insert into rush_foundation_results values ('decision_locked_conflicted_owner',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='decision_locked_applicant'),0::bigint,'an applicant cannot see their decision before it is released');
select extensions.is((select value from rush_foundation_results where key='decision_locked_panel'),1::bigint,'a panel member sees the unreleased decision');
select extensions.is((select value from rush_foundation_results where key='decision_locked_bystander'),0::bigint,'an unrelated member of the same cycle cannot see the decision');
select extensions.is((select value from rush_foundation_results where key='decision_locked_conflicted_owner'),0::bigint,'a cycle owner with a declared conflict cannot see the decision');

update rush.decisions set status='RELEASED', released_at=now() where id='10000000-0000-4000-8000-0000000000b5';
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a5","role":"authenticated"}';
set local role authenticated;
insert into rush_foundation_results values ('decision_released_applicant',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local "request.jwt.claims" = '{"iss":"http://127.0.0.1:54321/auth/v1","sub":"10000000-0000-4000-8000-0000000000a6","role":"authenticated"}';
insert into rush_foundation_results values ('decision_released_bystander',(select count(*) from rush.decisions where id='10000000-0000-4000-8000-0000000000b5'));
set local role postgres;
select extensions.is((select value from rush_foundation_results where key='decision_released_applicant'),1::bigint,'release makes the decision visible to the applicant who owns it');
select extensions.is((select value from rush_foundation_results where key='decision_released_bystander'),0::bigint,'release does not make the decision visible to anyone else');

select * from extensions.finish();
rollback;
