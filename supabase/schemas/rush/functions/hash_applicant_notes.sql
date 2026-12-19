CREATE OR REPLACE FUNCTION rush.hash_applicant_notes (
  target_application_id text
)
  RETURNS TABLE (
    source text,
    note   text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  open_stage text;
  rule record;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;
  -- No open vote is an empty list, not an error: the phone polls this on
  -- every load, including after the board closes the stage.
  open_stage := rush.current_hash_stage(app_row.cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(app_row.cycle_id, rule.voter_roles) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Free-text observations may include identifying details.
  if rush.has_cycle_role(app_row.cycle_id, array['PANEL']::rush.member_role[])
     and not rush.has_cycle_capability(app_row.cycle_id, 'CANDIDATE_ACCESS') then return; end if;
  if not (app_row.status = any(rule.ballot_statuses))
     or app_row.status in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
     or rush.actor_has_application_conflict(app_row.id)
     or not exists (
       select 1 from rush.hash_ballot_openings o where o.application_id = app_row.id and o.stage = open_stage
     )
     or exists (
       select 1 from rush.decisions d where d.application_id = app_row.id
         and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
     ) then return; end if;

  -- Group Case writes its note to evaluations.evidence; Speed Dating writes
  -- it to the single criterion rating (rate_speed_dating_applicant), so read
  -- whichever the round filled in.
  -- No evaluator id, and no timestamps: ordering by a hash of the row id keeps
  -- a note from being lined up against the roster to re-attribute it.
  return query
  select round.kind, written.note
  from rush.evaluation_assignments assignment
  join rush.rounds round
    on round.id = assignment.round_id
   and round.cycle_id = app_row.cycle_id
   and round.kind in ('SPEED_DATING', 'GROUP_CASE')
   and rush.peer_scores_released(round.status)
  join lateral (
    select evaluation.id, evaluation.evidence
    from rush.evaluations evaluation
    where evaluation.assignment_id = assignment.id
      and evaluation.voided_at is null
      and evaluation.status in ('SUBMITTED', 'LOCKED')
    order by evaluation.version desc
    limit 1
  ) evaluation on true
  cross join lateral (
    select coalesce(
      nullif(trim(evaluation.evidence), ''),
      (
        select nullif(trim(rating.note), '')
        from rush.criterion_ratings rating
        join rush.rubric_criteria criterion on criterion.id = rating.criterion_id
        where rating.evaluation_id = evaluation.id
        order by criterion.position
        limit 1
      )
    ) note
  ) written
  where assignment.application_id = app_row.id
    and written.note is not null
  order by round.kind, extensions.digest(evaluation.id, 'sha256');
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_applicant_notes"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_applicant_notes"(text) FROM PUBLIC;
