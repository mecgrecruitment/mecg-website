-- Resolve every current document audience against the private catalog.
-- Keep the existing RPCs and storage upload contract for older clients.
begin;

create index documents_kind_object_path on rush.documents (kind, object_path);

create function rush.resolve_document_read(p_audience text, p_reference text)
returns table (object_path text, cycle_id text)
language plpgsql stable security definer set search_path = ''
as $$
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

    allowed := rush.has_cycle_capability(target_application.cycle_id, 'CANDIDATE_ACCESS');
    if target_kind = 'HEADSHOT' and not allowed then
      open_stage := rush.current_hash_stage(target_application.cycle_id);
      if open_stage is not null then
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
$$;

revoke all on function rush.resolve_document_read(text, text) from public, anon, authenticated, service_role;

create function rush.can_read_resume_storage(target_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from rush.resolve_document_read('RESUME_STORAGE', target_path));
$$;

revoke all on function rush.can_read_resume_storage(text) from public, anon, authenticated, service_role;
grant execute on function rush.can_read_resume_storage(text) to authenticated, service_role;

drop policy storage_resumes_applicant_select on storage.objects;
drop policy storage_resumes_internal_select on storage.objects;
create policy storage_resumes_catalog_select on storage.objects for select to authenticated
using (bucket_id = 'resumes' and rush.can_read_resume_storage(name));

create or replace function rush.board_can_view_resume(target_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from rush.resolve_document_read('STAFF_RESUME_STORAGE', target_path));
$$;

create or replace function rush.authorize_resume_access(target_application_id text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  authorized record;
begin
  select * into authorized from rush.resolve_document_read('STAFF_RESUME', target_application_id);
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (rush.actor_id(), authorized.cycle_id, 'RESUME_VIEWED', 'Application', target_application_id);
  return authorized.object_path;
end;
$$;

create or replace function rush.authorize_headshot_access(target_application_id text)
returns text
language sql stable security definer set search_path = ''
as $$
  select d.object_path from rush.resolve_document_read('STAFF_HEADSHOT', target_application_id) d;
$$;

create or replace function rush.authorize_screening_resume(target_assignment_id text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  authorized record;
begin
  select * into authorized from rush.resolve_document_read('SCREENING_RESUME', target_assignment_id);
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (rush.actor_id(), authorized.cycle_id, 'SCREENING_RESUME_VIEWED', 'ScreeningAssignment', target_assignment_id);
  return authorized.object_path;
end;
$$;

create or replace function rush.my_ready_resume(target_path text default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'documentId', d.id, 'path', d.object_path, 'filename', d.original_filename,
    'size', d.verified_size, 'pageCount', d.page_count, 'readyAt', d.ready_at
  )
  from rush.application_documents d
  where d.owner_user_id = rush.actor_id()
    and d.status in ('READY', 'ATTACHED')
    and (target_path is null or d.object_path = target_path)
    and exists (select 1 from rush.resolve_document_read('APPLICANT_PREVIEW', d.object_path))
  order by d.ready_at desc
  limit 1;
$$;

commit;
