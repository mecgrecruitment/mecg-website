-- Who may read what. Safe to apply before or after the app deploy.
--
-- "Board, panel, owner, or an open cycle's recruitment committee" is written as
-- actor_cycles_with_role(BOARD, PANEL, OWNER) or
-- actor_cycles_with_capability('APPLICANT_OPERATIONS'): the second set holds the
-- committee only while the cycle is not closed or archived.

alter policy referrals_read_own_or_staff on rush.referrals using (
  referrer_id = (select rush.actor_id())
  or cycle_id in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
  or cycle_id in (select rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'))
);

alter policy events_read_cycle_staff on rush.events using (
  cycle_id in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
  or cycle_id in (select rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'))
);

alter policy checkins_read_cycle_staff on rush.checkins using (
  rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
  or rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'))
);

alter policy member_checkins_read_own_or_staff on rush.member_checkins using (
  member_id = (select rush.actor_id())
  or rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
  or rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'))
);

-- Staff who declared a conflict lose the applicant's notes, as they already lose
-- the application. A member still reads the notes they wrote.
alter policy event_impressions_read_own_or_staff on rush.event_impressions using (
  member_id = (select rush.actor_id())
  or (not coalesce(application_id in (select rush.actor_conflicted_application_ids()), false) and (
    rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
  or rush.event_cycle_id(event_id) in (select rush.actor_cycles_with_capability('APPLICANT_OPERATIONS'))
  ))
);

-- Applicants get their own group and prompt from rush.applicant_schedule().
alter policy groups_read on rush.case_groups using (
  cycle_id in (select rush.actor_cycles_with_role(array['MEMBER', 'BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
);

-- An assignment grants nothing once the evaluator's membership is deactivated.

CREATE OR REPLACE FUNCTION rush.actor_assigned_application_ids()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 64
 SET search_path TO ''
AS $function$
  select ea.application_id
  from rush.evaluation_assignments ea
  join rush.applications a on a.id = ea.application_id
  where ea.evaluator_id = (select rush.actor_id())
    and exists (select 1 from rush.memberships m
      where m.cycle_id = a.cycle_id and m.user_id = ea.evaluator_id and m.active);
$function$;

alter policy pnms_read_internal on rush.pnms using (
  exists (
    select 1 from rush.applications a
    where a.pnm_id = pnms.id
      and not exists (select 1 from rush.conflict_declarations c
        where c.application_id = a.id and c.declarer_id = (select rush.actor_id()))
      and (
        a.cycle_id in (select rush.actor_cycles_with_role(array['BOARD', 'PANEL', 'OWNER']::rush.member_role[]))
        or (a.cycle_id in (select rush.actor_cycles_with_capability('CANDIDATE_ACCESS'))
          and not coalesce(a.cycle_id in (select rush.actor_active_screening_reviewer_cycles()), false))
        or (a.id in (select rush.actor_assigned_application_ids())
          and not coalesce(a.cycle_id in (select rush.actor_active_screening_reviewer_cycles()), false))
      )
  )
);

CREATE OR REPLACE FUNCTION rush.authorize_headshot_access(target_application_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  target_application rush.applications%rowtype;
  open_stage text;
  rule record;
  on_ballot boolean := false;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into target_application
  from rush.applications
  where id = target_application_id;

  if target_application.id is null then
    raise exception 'headshot not found' using errcode = 'P0002';
  end if;
  open_stage := rush.current_hash_stage(target_application.cycle_id);
  if open_stage is not null then
    select * into rule from rush.hash_stage_rule(open_stage);
    -- A portrait request checks only this applicant. Do not materialize
    -- and sort the entire ballot each time a phone loads a photo.
    on_ballot := target_application.status = any(rule.ballot_statuses)
      and target_application.status not in ('DRAFT', 'WITHDRAWN', 'REJECTED', 'OFFERED', 'WAITLISTED')
      and rush.has_cycle_role(target_application.cycle_id, rule.voter_roles)
      and exists (
        select 1 from rush.hash_ballot_openings o where o.application_id = target_application.id and o.stage = open_stage
      )
      and not exists (
        select 1 from rush.decisions d where d.application_id = target_application.id
          and d.status in ('PENDING', 'APPROVED', 'LOCKED', 'RELEASED')
      );
  end if;
  if not rush.has_cycle_capability(target_application.cycle_id, 'CANDIDATE_ACCESS')
     and not on_ballot
     and not exists (
       select 1 from rush.actor_assigned_application_ids() assigned(id)
       where assigned.id = target_application.id
     )
     and not (
       rush.has_cycle_role(target_application.cycle_id, array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
       and exists (
         select 1
         from rush.round_participations participation
         join rush.rounds round on round.id = participation.round_id
         where participation.application_id = target_application.id
           and round.kind = 'SPEED_DATING'
           and round.status in ('PUBLISHED','ACTIVE')
       )
     ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if rush.actor_has_application_conflict(target_application.id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if target_application.headshot_storage_path is null then
    raise exception 'headshot not found' using errcode = 'P0002';
  end if;

  return target_application.headshot_storage_path;
end;
$function$;

-- Drafts were never submitted and withdrawals left the cycle: neither is named
-- to the membership.

CREATE OR REPLACE FUNCTION rush.member_applicants(target_cycle_id text)
 RETURNS TABLE(id text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.id,p.name from rush.applications a join rush.pnms p on p.id=a.pnm_id
  where a.cycle_id=target_cycle_id
    and a.status not in ('DRAFT','WITHDRAWN')
    and rush.has_cycle_role(target_cycle_id,array['MEMBER','BOARD','PANEL','OWNER']::rush.member_role[])
    and not rush.is_active_screening_reviewer(target_cycle_id)
  order by p.name;
$function$;

-- Speed Dating results hide a conflicted viewer's applicant and a conflicted
-- grader's score, as group_case_results does.

CREATE OR REPLACE FUNCTION rush.speed_dating_results(target_round_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  result jsonb;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into round_row from rush.rounds where id = target_round_id;
  if round_row.id is null then raise exception 'round missing' using errcode = 'P0002'; end if;
  if not rush.has_cycle_role(round_row.cycle_id, array['BOARD','PANEL','OWNER']::rush.member_role[]) then
    raise exception 'board role required' using errcode = '42501';
  end if;
  if round_row.kind <> 'SPEED_DATING' then
    raise exception 'not a Speed Dating round' using errcode = '55000';
  end if;

  with applicant as (
    select application.id, pnm.name, application.status::text status
    from rush.round_participations participation
    join rush.applications application on application.id = participation.application_id
    join rush.pnms pnm on pnm.id = application.pnm_id
    where participation.round_id = target_round_id
      and application.status not in ('DRAFT', 'WITHDRAWN')
      and not exists (select 1 from rush.conflict_declarations conflict
        where conflict.application_id = application.id and conflict.declarer_id = actor)
  ),
  scored as (
    select
      applicant.id application_id,
      assignment.evaluator_id,
      profile.display_name evaluator_name,
      evaluation.submitted_at,
      evaluation.updated_at,
      evaluation.session,
      rating.score,
      nullif(trim(rating.note), '') note
    from applicant
    join rush.evaluation_assignments assignment
      on assignment.round_id = target_round_id
     and assignment.application_id = applicant.id
    join rush.profiles profile on profile.id = assignment.evaluator_id
    join lateral (
      select evaluation.id, evaluation.submitted_at, evaluation.updated_at, evaluation.session
      from rush.evaluations evaluation
      where evaluation.assignment_id = assignment.id
        and evaluation.voided_at is null
        and evaluation.status in ('SUBMITTED', 'LOCKED')
      order by evaluation.version desc
      limit 1
    ) evaluation on true
    join lateral (
      select rating.score, rating.note
      from rush.criterion_ratings rating
      join rush.rubric_criteria criterion on criterion.id = rating.criterion_id
      where rating.evaluation_id = evaluation.id
      order by criterion.position
      limit 1
    ) rating on true
    -- A row with a null score is a note-only save: listed, never counted.
    where not exists (select 1 from rush.conflict_declarations conflict
      where conflict.application_id = applicant.id and conflict.declarer_id = assignment.evaluator_id)
  ),
  grader as (
    select
      evaluator_id,
      evaluator_name,
      count(score)::integer score_count,
      avg(score) mean,
      stddev_pop(score) sd,
      count(note)::integer note_count
    from scored
    group by evaluator_id, evaluator_name
  ),
  normalized as (
    select
      s.*,
      case when g.score_count >= 3 and g.sd > 0 then (s.score - g.mean) / g.sd
           else s.score - g.mean end z
    from scored s
    join grader g on g.evaluator_id = s.evaluator_id
  ),
  stats as (
    select
      application_id,
      count(score)::integer score_count,
      round(avg(score), 2) mean,
      round((percentile_cont(0.5) within group (order by score))::numeric, 1) median,
      case when count(score) >= 2 then round(stddev_pop(score), 2) end sd,
      least(5, greatest(1, round(3 + avg(z), 2))) adjusted,
      jsonb_build_array(
        count(*) filter (where score = 1),
        count(*) filter (where score = 2),
        count(*) filter (where score = 3),
        count(*) filter (where score = 4),
        count(*) filter (where score = 5)
      ) histogram,
      jsonb_agg(jsonb_build_object(
        'evaluatorName', evaluator_name,
        'evaluatorId', evaluator_id,
        'session', session,
        'score', score,
        'note', coalesce(note, ''),
        'submittedAt', submitted_at
      ) order by updated_at desc, evaluator_name) scores
    from normalized
    group by application_id
  ),
  ranked as (
    select
      applicant.id,
      applicant.name,
      applicant.status,
      stats.mean,
      stats.median,
      coalesce(stats.score_count, 0) score_count,
      stats.sd,
      stats.adjusted,
      coalesce(stats.histogram, '[0, 0, 0, 0, 0]'::jsonb) histogram,
      coalesce(stats.score_count, 0) < 8 thin,
      coalesce(stats.sd >= 1.0, false) split,
      coalesce(stats.scores, '[]'::jsonb) scores
    from applicant
    left join stats on stats.application_id = applicant.id
  )
  select jsonb_build_object(
    'roundId', round_row.id,
    'roundName', round_row.name,
    'roundStatus', round_row.status::text,
    'summary', (
      select jsonb_build_object(
        'applicants', count(*),
        'graded', count(*) filter (where score_count > 0),
        'graders', (select count(*) from grader),
        'thin', count(*) filter (where thin),
        'split', count(*) filter (where split),
        'scores', coalesce(sum(score_count), 0)
      )
      from ranked
    ),
    'applicants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'applicationId', id,
        'name', name,
        'status', status,
        'mean', mean,
        'median', median,
        'count', score_count,
        'stddev', sd,
        'adjusted', adjusted,
        'histogram', histogram,
        'thin', thin,
        'split', split,
        'scores', scores
      ) order by adjusted desc nulls last, mean desc nulls last, name, id)
      from ranked
    ), '[]'::jsonb),
    'graders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'evaluatorId', evaluator_id,
        'evaluatorName', evaluator_name,
        'count', score_count,
        'mean', round(mean, 2),
        'stddev', case when score_count >= 2 then round(sd, 2) end,
        'notes', note_count
      ) order by score_count desc, evaluator_name, evaluator_id)
      from grader
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$function$;

-- A recused judge gets no scoring row on the offline backup sheet.

CREATE OR REPLACE FUNCTION rush.export_group_case_backup(target_cycle_id text, target_round_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  round_row rush.rounds%rowtype;
  cycle_name text;
  active_rubric_id text;
  active_rubric_version integer;
  file_id uuid := gen_random_uuid();
  result jsonb;
begin
  if actor is null or not rush.has_cycle_role(
    target_cycle_id,
    array['BOARD', 'OWNER']::rush.member_role[]
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into round_row
  from rush.rounds
  where id = target_round_id and cycle_id = target_cycle_id;
  if round_row.id is null then
    raise exception 'round missing' using errcode = 'P0002';
  end if;
  if round_row.kind <> 'GROUP_CASE' then
    raise exception 'round must be Group Case' using errcode = '22023';
  end if;
  if round_row.status not in ('PUBLISHED', 'ACTIVE') then
    raise exception 'Group Case backup is available only while the round is published or active' using errcode = '55000';
  end if;

  select cycle.name into cycle_name
  from rush.rush_cycles cycle
  where cycle.id = target_cycle_id;

  select rubric.id, rubric.version
  into active_rubric_id, active_rubric_version
  from rush.rubrics rubric
  where rubric.round_id = target_round_id
  order by rubric.version desc
  limit 1;
  if active_rubric_id is null then
    raise exception 'rubric missing' using errcode = 'P0002';
  end if;

  with candidate_applications as (
    select member.application_id
    from rush.case_group_members member
    join rush.case_groups case_group on case_group.id = member.group_id
    where case_group.cycle_id = target_cycle_id
    union
    select participation.application_id
    from rush.round_participations participation
    where participation.round_id = target_round_id
    union
    select assignment.application_id
    from rush.evaluation_assignments assignment
    where assignment.round_id = target_round_id
      and assignment.status <> 'RECUSED'
  ), backup_rows as (
    select
      case_group.id as group_id,
      case_group.name as group_name,
      assignment.id as assignment_id,
      assignment.evaluator_id,
      evaluator.display_name as evaluator_name,
      application.id as application_id,
      applicant.name as applicant_name,
      coalesce(assignment.status::text, 'UNASSIGNED') as status
    from candidate_applications candidate
    join rush.applications application
      on application.id = candidate.application_id
     and application.cycle_id = target_cycle_id
    join rush.pnms applicant on applicant.id = application.pnm_id
    left join rush.case_group_members member on member.application_id = application.id
    left join rush.case_groups case_group
      on case_group.id = member.group_id
     and case_group.cycle_id = target_cycle_id
    left join rush.evaluation_assignments assignment
      on assignment.round_id = target_round_id
     and assignment.application_id = application.id
     and assignment.status <> 'RECUSED'
    left join rush.profiles evaluator on evaluator.id = assignment.evaluator_id
  )
  select jsonb_build_object(
    'fileId', file_id::text,
    'cycleId', target_cycle_id,
    'cycleName', cycle_name,
    'roundId', target_round_id,
    'roundName', round_row.name,
    'rubricVersion', active_rubric_version,
    'exportedAt', now(),
    'criteria', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', criterion.id,
        'key', criterion.key,
        'name', criterion.name,
        'weight', criterion.weight,
        'required', criterion.required,
        'position', criterion.position
      ) order by criterion.position)
      from rush.rubric_criteria criterion
      where criterion.rubric_id = active_rubric_id
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'groupId', row.group_id,
        'groupName', coalesce(row.group_name, 'Unassigned group'),
        'assignmentId', row.assignment_id,
        'evaluatorId', row.evaluator_id,
        'evaluatorName', coalesce(row.evaluator_name, 'Unassigned judge'),
        'applicationId', row.application_id,
        'applicantName', row.applicant_name,
        'status', row.status
      ) order by row.group_name nulls first, row.applicant_name, row.evaluator_name nulls first)
      from backup_rows row
    ), '[]'::jsonb)
  ) into result;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (
    actor,
    target_cycle_id,
    'GROUP_CASE_BACKUP_EXPORTED',
    'Round',
    target_round_id,
    jsonb_build_object(
      'fileId', file_id,
      'format', 'CSV',
      'rubricVersion', active_rubric_version,
      'rowCount', jsonb_array_length(result->'rows')
    )
  );

  return result;
end;
$function$;

-- The case group shown is this cycle's, never a finished cycle's.

CREATE OR REPLACE FUNCTION rush.applicant_schedule()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with my_apps as (
    select distinct on (a.cycle_id) a.id,a.cycle_id,a.status from rush.applications a join rush.pnms p on p.id=a.pnm_id
    where p.auth_user_id=rush.actor_id() order by a.cycle_id,a.created_at desc
  )
  select jsonb_build_object(
    'rsvps',coalesce((select jsonb_agg(jsonb_build_object('slotId',s.id,'eventId',e.id,'eventName',e.name,'startsAt',s.starts_at,'endsAt',s.ends_at,'location',e.location) order by s.starts_at)
      from my_apps ma join rush.slot_rsvps r on r.application_id=ma.id join rush.event_slots s on s.id=r.slot_id join rush.events e on e.id=s.event_id),'[]'::jsonb),
    'group',(select jsonb_build_object('name',g.name,'prompt',g.prompt) from my_apps ma join rush.case_group_members m on m.application_id=ma.id join rush.case_groups g on g.id=m.group_id join rush.rush_cycles gc on gc.id=g.cycle_id where gc.status not in ('CLOSED','ARCHIVED') order by g.created_at desc limit 1),
    'buddy',(select jsonb_build_object('slotId',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) from my_apps ma join rush.buddy_bookings b on b.application_id=ma.id join rush.buddy_slots s on s.id=b.slot_id order by s.starts_at desc limit 1),
    'buddies',coalesce((select jsonb_agg(jsonb_build_object('slotId',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) order by s.starts_at) from my_apps ma join rush.buddy_bookings b on b.application_id=ma.id join rush.buddy_slots s on s.id=b.slot_id),'[]'::jsonb),
    'openSlots',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'eventId',e.id,'eventName',e.name,'startsAt',s.starts_at,'endsAt',s.ends_at,'remaining',s.capacity-(select count(*) from rush.slot_rsvps x where x.slot_id=s.id)) order by s.starts_at)
      from my_apps ma join rush.rush_cycles c on c.id=ma.cycle_id join rush.events e on e.cycle_id=ma.cycle_id join rush.event_slots s on s.event_id=e.id
      where ma.status not in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK') and e.status='PUBLISHED' and e.visibility in ('PUBLIC','INVITE') and s.starts_at>now()
        and (e.visibility='PUBLIC' or ma.status in ('INVITED','GROUP_CASE','IN_PROCESS','FINAL_REVIEW','OFFERED','WAITLISTED'))
        and not exists(select 1 from rush.slot_rsvps own where own.application_id=ma.id and own.slot_id=s.id)
        and (select count(*) from rush.slot_rsvps x where x.slot_id=s.id)<s.capacity),'[]'::jsonb),
    'openBuddy',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'cycleId',s.cycle_id,'startsAt',s.starts_at,'endsAt',s.ends_at) order by s.starts_at)
      from my_apps ma join rush.rush_cycles c on c.id=ma.cycle_id join rush.buddy_slots s on s.cycle_id=ma.cycle_id
      where ma.status not in ('DRAFT','NEEDS_INFO','REJECTED','WITHDRAWN') and c.status in ('OPEN','IN_PROCESS','DECISION_LOCK') and s.starts_at>now()
        and not exists(select 1 from rush.buddy_bookings b where b.slot_id=s.id)),'[]'::jsonb)
  );
$function$;

-- Same masking as applicant_dashboard(): an outcome stays "in final review"
-- until a decision is released.

CREATE OR REPLACE FUNCTION rush.my_application_submission_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  application_row rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select a.* into application_row
  from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  join rush.rush_cycles c on c.id = a.cycle_id
  where p.auth_user_id = actor and c.status <> 'ARCHIVED'
  order by c.created_at desc
  limit 1;
  if application_row.id is null then return null; end if;

  return jsonb_build_object(
    'applicationId', application_row.id,
    'status', case
      when application_row.status in ('OFFERED', 'WAITLISTED', 'REJECTED') and not exists (
        select 1 from rush.decisions d where d.application_id = application_row.id and d.status = 'RELEASED'
      ) then 'FINAL_REVIEW'
      else application_row.status::text end,
    'submitted', application_row.submitted_at is not null
      and application_row.status not in ('DRAFT', 'NEEDS_INFO')
  );
end;
$function$;

-- The member page offers the buddy availability form to the recruitment
-- committee, so saving it has to work for them.

CREATE OR REPLACE FUNCTION rush.create_buddy_slot(target_cycle_id text, slot_starts_at timestamp with time zone, slot_ends_at timestamp with time zone)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result_id text;
begin
  if rush.actor_id() is null or not rush.has_cycle_role(target_cycle_id, array['MEMBER','BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[]) then raise exception 'forbidden' using errcode='42501'; end if;
  insert into rush.buddy_slots (cycle_id, member_id, starts_at, ends_at) values (target_cycle_id, rush.actor_id(), slot_starts_at, slot_ends_at) returning id into result_id;
  return result_id;
end; $function$;
