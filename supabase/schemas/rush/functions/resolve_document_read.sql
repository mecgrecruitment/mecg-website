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
