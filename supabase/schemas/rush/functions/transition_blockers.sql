CREATE OR REPLACE FUNCTION rush.transition_blockers (
  p_machine text,
  p_id      text,
  p_to      text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_check text;
  v_cycle rush.rush_cycles%rowtype;
  v_round rush.rounds%rowtype;
  v_from text;
  v_out jsonb := '[]'::jsonb;
  v_summary jsonb;
  v_count integer;
begin
  if p_machine = 'cycle' then
    select * into v_cycle from rush.rush_cycles where id = p_id;
    v_from := v_cycle.status::text;
  else
    select * into v_round from rush.rounds where id = p_id;
    v_from := v_round.status::text;
    select * into v_cycle from rush.rush_cycles where id = v_round.cycle_id;
  end if;
  select t.readiness_check into v_check
  from rush.state_transitions t
  where t.machine = p_machine and t.from_state = v_from and t.to_state = p_to;
  if v_check is null then
    return v_out;
  end if;

  if v_check = 'cycle_open' then
    if v_cycle.opens_at is null or v_cycle.closes_at is null then
      v_out := v_out || jsonb_build_object('code', 'WINDOW_MISSING', 'severity', 'blocker', 'overridable', false,
        'message', 'Set when applications open and close.', 'fix', 'settings.window', 'fixId', null, 'count', null);
    elsif v_cycle.closes_at <= now() then
      v_out := v_out || jsonb_build_object('code', 'WINDOW_ENDED', 'severity', 'blocker', 'overridable', false,
        'message', 'The application window has already ended.', 'fix', 'settings.window', 'fixId', null, 'count', null);
    end if;
    select count(*) into v_count from rush.application_questions q where q.cycle_id = v_cycle.id;
    if v_count = 0 then
      v_out := v_out || jsonb_build_object('code', 'NO_QUESTIONS', 'severity', 'blocker', 'overridable', false,
        'message', 'The application has no questions.', 'fix', 'settings.questions', 'fixId', null, 'count', 0);
    end if;
    select count(*) into v_count from rush.rounds r where r.cycle_id = v_cycle.id;
    if v_count = 0 then
      v_out := v_out || jsonb_build_object('code', 'NO_ROUNDS', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle has no rounds.', 'fix', 'rounds', 'fixId', null, 'count', 0);
    end if;
    -- Screening gets its rubric when its first batch is created.
    select count(*) into v_count from rush.rounds r
    where r.cycle_id = v_cycle.id and r.kind <> 'APPLICATION_SCREEN'
      and not exists (select 1 from rush.rubrics b join rush.rubric_criteria k on k.rubric_id = b.id where b.round_id = r.id);
    if v_count > 0 then
      v_out := v_out || jsonb_build_object('code', 'ROUND_WITHOUT_RUBRIC', 'severity', 'blocker', 'overridable', false,
        'message', format('%s %s no rubric with criteria.', v_count, case when v_count = 1 then 'round has' else 'rounds have' end),
        'fix', 'rounds', 'fixId', null, 'count', v_count);
    end if;
    if not exists (
      select 1 from rush.memberships m join rush.profiles p on p.id = m.user_id
      where m.cycle_id = v_cycle.id and m.role = 'OWNER' and m.active and p.active
    ) then
      v_out := v_out || jsonb_build_object('code', 'NO_OWNER', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle has no active Owner.', 'fix', 'people', 'fixId', null, 'count', 0);
    end if;
    select count(*) into v_count from rush.memberships m join rush.profiles p on p.id = m.user_id
    where m.cycle_id = v_cycle.id and m.role = 'MEMBER' and m.active and p.active;
    if v_count < 2 then
      v_out := v_out || jsonb_build_object('code', 'FEW_EVALUATORS', 'severity', 'warning', 'overridable', false,
        'message', format('Only %s active %s to evaluate. Check staffing before grading opens.', v_count, case when v_count = 1 then 'member' else 'members' end),
        'fix', 'people', 'fixId', null, 'count', v_count);
    end if;

  elsif v_check = 'cycle_rounds_closed' then
    select count(*) into v_count from rush.rounds r
    where r.cycle_id = v_cycle.id and r.status not in ('FROZEN', 'FINALIZED', 'ARCHIVED');
    if v_count > 0 then
      v_out := v_out || jsonb_build_object('code', 'ROUNDS_OPEN', 'severity', 'blocker', 'overridable', false,
        'message', format('%s %s still open. Close grading on every round first.', v_count, case when v_count = 1 then 'round is' else 'rounds are' end),
        'fix', 'rounds', 'fixId', null, 'count', v_count);
    end if;

  elsif v_check = 'round_open' then
    if v_cycle.status not in ('OPEN', 'IN_PROCESS') then
      v_out := v_out || jsonb_build_object('code', 'CYCLE_STATE', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle must be open or in process before a round can open.', 'fix', 'settings.status', 'fixId', null, 'count', null);
    end if;

  elsif v_check = 'round_close' then
    if v_cycle.status not in ('OPEN', 'IN_PROCESS', 'DECISION_LOCK') then
      v_out := v_out || jsonb_build_object('code', 'CYCLE_STATE', 'severity', 'blocker', 'overridable', false,
        'message', 'The cycle is not in a state where grading can close.', 'fix', 'settings.status', 'fixId', null, 'count', null);
    end if;
    -- Screening has its own three-review batch and freeze contract; its coverage
    -- is not an interview-coverage question (round_close_summary refuses it).
    if v_round.kind <> 'APPLICATION_SCREEN' then
      v_summary := rush.round_close_summary(p_id);
      if (v_summary->>'applicants')::integer = 0 then
        v_out := v_out || jsonb_build_object('code', 'NO_APPLICANTS', 'severity', 'blocker', 'overridable', true,
          'message', 'No applicants are enrolled or assigned to this round.', 'fix', 'round.coverage', 'fixId', p_id, 'count', 0);
      end if;
      if (v_summary->>'applicantsIncomplete')::integer > 0 then
        v_count := (v_summary->>'applicantsIncomplete')::integer;
        v_out := v_out || jsonb_build_object('code', 'INCOMPLETE_COVERAGE', 'severity', 'blocker', 'overridable', true,
          'message', format('%s %s still need valid evaluations to meet their review requirements.', v_count, case when v_count = 1 then 'applicant' else 'applicants' end),
          'fix', 'round.coverage', 'fixId', p_id, 'count', v_count);
      end if;
      if (v_summary->>'openAssignments')::integer > 0 then
        v_count := (v_summary->>'openAssignments')::integer;
        v_out := v_out || jsonb_build_object('code', 'OPEN_ASSIGNMENTS', 'severity', 'blocker', 'overridable', true,
          'message', format('%s %s unfinished. Closing locks them.', v_count, case when v_count = 1 then 'assignment is' else 'assignments are' end),
          'fix', 'round.coverage', 'fixId', p_id, 'count', v_count);
      end if;
    end if;
  end if;
  return v_out;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."transition_blockers"(text, text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."transition_blockers"(text, text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.transition_blockers(text, text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.transition_blockers(text, text, text) FROM service_role;
