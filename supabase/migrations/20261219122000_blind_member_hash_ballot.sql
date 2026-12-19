-- Keep the existing ballot payload and rating access while withholding identifying details from panel-only voters.

CREATE OR REPLACE FUNCTION rush.hash_ballot (
  target_cycle_id text
)
  RETURNS TABLE (
    id         text,
    name       text,
    major      text,
    class_year text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  open_stage text;
  rule record;
  blind boolean;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- No open vote is an empty list, not an error: the board's decision page
  -- reads this on every load, including the weeks when nothing is open.
  open_stage := rush.current_hash_stage(target_cycle_id);
  if open_stage is null then return; end if;
  select * into rule from rush.hash_stage_rule(open_stage);
  if not rush.has_cycle_role(target_cycle_id, rule.voter_roles) then
    raise exception 'membership required' using errcode = '42501';
  end if;

  blind := rush.has_cycle_role(target_cycle_id, array['PANEL']::rush.member_role[])
    and not rush.has_cycle_capability(target_cycle_id, 'CANDIDATE_ACCESS');

  return query
  select a.id,
    case when blind then 'Applicant ' || upper(substr(encode(extensions.digest(a.id, 'sha256'), 'hex'), 1, 6))
         else p.name end,
    case when not blind then p.major end,
    case when not blind then p.class_year::text end
  from rush.applications a
  join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = open_stage
  join rush.pnms p on p.id = a.pnm_id
  where a.cycle_id = target_cycle_id
    and a.status = any(rule.ballot_statuses)
    -- Decided and withdrawn applicants were never on the final ballot and stay
    -- off it; a stage ballot never contains these statuses so the filter costs
    -- nothing, and it holds even if a future enum value widens the FINAL list.
    and a.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
    and not exists (
      select 1 from rush.conflict_declarations cd
      where cd.application_id = a.id and cd.declarer_id = actor
    )
    -- A sealed applicant remains visible for discussion until recording.
    -- member_hash_live separates these read-only rows from votable ones.
    and not exists (
      select 1 from rush.decisions d
      where d.application_id = a.id
        and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
    )
  order by 2, a.id;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."hash_ballot"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."hash_ballot"(text) FROM PUBLIC;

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

CREATE OR REPLACE FUNCTION rush.resolve_document_read (
  p_audience  text,
  p_reference text
)
  RETURNS TABLE (
    object_path text,
    cycle_id    text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  target_application rush.applications%rowtype;
  target_kind text;
  open_stage text;
  ballot_rule record;
  on_ballot boolean := false;
  allowed boolean;
begin
  if actor is null then
    if p_audience in ('APPLICANT_PREVIEW', 'RESUME_STORAGE', 'STAFF_RESUME_STORAGE') then return; end if;
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  if p_audience in ('APPLICANT_PREVIEW', 'RESUME_STORAGE', 'STAFF_RESUME_STORAGE') then
    return query
    select d.object_path, d.cycle_id
    from rush.documents d
    left join rush.applications app on app.id = d.application_id and app.cycle_id = d.cycle_id
    where d.kind = 'RESUME' and d.object_path = p_reference
      and (
        (p_audience in ('APPLICANT_PREVIEW', 'RESUME_STORAGE')
          and d.uploader_id = actor
          and (d.state = 'VALIDATED' or (d.state = 'UPLOADING' and p_audience = 'RESUME_STORAGE')
            or (d.state = 'ATTACHED' and app.resume_storage_path = d.object_path)))
        or (p_audience in ('RESUME_STORAGE', 'STAFF_RESUME_STORAGE')
          and d.state = 'ATTACHED' and app.resume_storage_path = d.object_path
          and rush.has_cycle_capability(app.cycle_id, 'CANDIDATE_ACCESS')
          and not rush.is_active_screening_reviewer(app.cycle_id)
          and not rush.actor_has_application_conflict(app.id))
      );
    return;
  end if;

  if p_audience = 'SCREENING_RESUME' then
    select app.* into target_application
    from rush.screening_assignments a
    join rush.screening_packets p on p.id = a.packet_id
    join rush.screening_batches b on b.id = p.batch_id
    join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = a.reviewer_id and sr.active
    join rush.applications app on app.id = p.application_id and app.cycle_id = b.cycle_id
    where a.id = p_reference
      and a.reviewer_id = actor and a.status = 'ASSIGNED' and b.status = 'PUBLISHED'
      and rush.is_eligible_screening_reviewer(b.cycle_id, actor);
    if target_application.id is null then
      raise exception 'assignment not found' using errcode = 'P0002';
    end if;
    target_kind := 'RESUME';
    allowed := true;
  elsif p_audience in ('STAFF_RESUME', 'STAFF_HEADSHOT') then
    target_kind := case when p_audience = 'STAFF_RESUME' then 'RESUME' else 'HEADSHOT' end;
    select * into target_application from rush.applications where id = p_reference;
    if target_application.id is null then
      raise exception '% not found', lower(target_kind) using errcode = 'P0002';
    end if;

    allowed := rush.has_cycle_capability(target_application.cycle_id, 'CANDIDATE_ACCESS')
      and (target_kind <> 'RESUME' or not rush.is_active_screening_reviewer(target_application.cycle_id));
    if target_kind = 'HEADSHOT' and not allowed then
      open_stage := rush.current_hash_stage(target_application.cycle_id);
      -- Ballot eligibility alone grants no portrait access to a blind panelist.
      if open_stage is not null and not rush.has_cycle_role(target_application.cycle_id, array['PANEL']::rush.member_role[]) then
        select * into ballot_rule from rush.hash_stage_rule(open_stage);
        on_ballot := target_application.status = any(ballot_rule.ballot_statuses)
          and target_application.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
          and rush.has_cycle_role(target_application.cycle_id, ballot_rule.voter_roles)
          and exists (
            select 1 from rush.hash_ballot_openings o
            where o.application_id = target_application.id and o.stage = open_stage
          )
          and not exists (
            select 1 from rush.decisions d where d.application_id = target_application.id
              and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
          );
      end if;
      allowed := on_ballot
        or exists (
          select 1 from rush.evaluation_assignments a join rush.rounds r on r.id = a.round_id
          where a.application_id = target_application.id and a.evaluator_id = actor
            and r.cycle_id = target_application.cycle_id
        )
        or (
          rush.has_cycle_role(target_application.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
          and exists (
            select 1 from rush.round_participations p join rush.rounds r on r.id = p.round_id
            where p.application_id = target_application.id and r.cycle_id = target_application.cycle_id
              and r.kind = 'SPEED_DATING' and r.status in ('PUBLISHED','ACTIVE')
          )
        );
    end if;
  else
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if not coalesce(allowed, false) or rush.actor_has_application_conflict(target_application.id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query select d.object_path, d.cycle_id from rush.documents d
  where d.application_id = target_application.id and d.cycle_id = target_application.cycle_id
    and d.kind = target_kind and d.state = 'ATTACHED'
    and d.object_path = case when target_kind = 'RESUME' then target_application.resume_storage_path
                            else target_application.headshot_storage_path end
  limit 1;
  if not found then
    raise exception '% not found', lower(target_kind) using errcode = 'P0002';
  end if;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."resolve_document_read"(text, text) TO "postgres";

REVOKE ALL ON FUNCTION "rush"."resolve_document_read"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.resolve_document_read(text, text) FROM authenticated;

REVOKE ALL ON FUNCTION rush.resolve_document_read(text, text) FROM service_role;
