-- A catalog for private applicant files. Legacy upload commands still write their
-- existing records. Catalog updates share those transactions and the existing
-- authorization functions resolve the canonical lifecycle.
begin;

lock table rush.applications, rush.application_documents in share row exclusive mode;

create table rush.documents (
  id text primary key,
  kind text not null check (kind in ('RESUME', 'HEADSHOT', 'TAKE_HOME')),
  bucket text generated always as (case kind
    when 'RESUME' then 'resumes' when 'HEADSHOT' then 'candidate-photos' else 'take-home'
  end) stored,
  object_path text not null,
  cycle_id text not null references rush.rush_cycles(id) on delete cascade,
  application_id text references rush.applications(id) on delete cascade,
  uploader_id uuid references rush.profiles(id) on delete set null,
  state text not null check (state in ('UPLOADING', 'VALIDATED', 'ATTACHED', 'SUPERSEDED', 'REJECTED', 'PURGED')),
  constraint document_attached_requires_application check (state <> 'ATTACHED' or application_id is not null)
);
alter table rush.documents enable row level security;
alter table rush.documents force row level security;
revoke all on table rush.documents from public, anon, authenticated, service_role;
grant select on table rush.documents to service_role;
create index documents_application_file on rush.documents (application_id, kind, object_path) where state = 'ATTACHED';

create function rush.resume_catalog_state(p_legacy_state text)
returns text language sql immutable strict set search_path = ''
as $$
  select case p_legacy_state when 'PENDING' then 'UPLOADING' when 'READY' then 'VALIDATED'
    when 'DELETED' then 'PURGED' else p_legacy_state end;
$$;

insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
select 'resume:' || d.id, 'RESUME', d.object_path, d.cycle_id, d.application_id, d.owner_user_id,
  rush.resume_catalog_state(d.status)
from rush.application_documents d;

insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
select 'headshot:' || a.id || ':' || a.headshot_storage_path, 'HEADSHOT',
  a.headshot_storage_path, a.cycle_id, a.id, p.auth_user_id, 'ATTACHED'
from rush.applications a
join rush.pnms p on p.id = a.pnm_id
where a.headshot_storage_path is not null;

create function rush.sync_resume_document()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from rush.documents where id = 'resume:' || old.id;
    return old;
  end if;
  insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
  values ('resume:' || new.id, 'RESUME', new.object_path, new.cycle_id, new.application_id,
    new.owner_user_id, rush.resume_catalog_state(new.status))
  on conflict (id) do update set object_path = excluded.object_path, cycle_id = excluded.cycle_id,
    application_id = excluded.application_id, uploader_id = excluded.uploader_id, state = excluded.state;
  return new;
end;
$$;

create function rush.sync_headshot_document()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.headshot_storage_path is not distinct from new.headshot_storage_path then
      return new;
    end if;
    update rush.documents set state = 'SUPERSEDED'
    where id = 'headshot:' || old.id || ':' || old.headshot_storage_path and state = 'ATTACHED';
  end if;
  if new.headshot_storage_path is not null then
    insert into rush.documents (id, kind, object_path, cycle_id, application_id, uploader_id, state)
    select 'headshot:' || new.id || ':' || new.headshot_storage_path, 'HEADSHOT',
      new.headshot_storage_path, new.cycle_id, new.id, p.auth_user_id, 'ATTACHED'
    from rush.pnms p where p.id = new.pnm_id
    on conflict (id) do update set state = excluded.state, uploader_id = excluded.uploader_id;
  end if;
  return new;
end;
$$;

create trigger sync_resume_document after insert or update or delete on rush.application_documents
for each row execute function rush.sync_resume_document();
create trigger sync_headshot_document after insert or update of headshot_storage_path on rush.applications
for each row execute function rush.sync_headshot_document();

-- Internal lookup only. The caller must first authorize the application, including
-- the screening assignment, conflict, or ballot scope relevant to the read.
create function rush.document_is_attached(p_application_id text, p_kind text, p_path text)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from rush.documents d
    where d.application_id = p_application_id and d.kind = p_kind and d.object_path = p_path
      and d.state = 'ATTACHED'
  );
$$;

revoke all on function rush.resume_catalog_state(text), rush.sync_resume_document(), rush.sync_headshot_document(),
  rush.document_is_attached(text, text, text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION rush.authorize_resume_access(target_application_id text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  target_application rush.applications%rowtype;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select * into target_application
  from rush.applications
  where id = target_application_id;

  if target_application.id is null then
    raise exception 'resume not found' using errcode = 'P0002';
  end if;
  if not rush.has_cycle_capability(target_application.cycle_id, 'CANDIDATE_ACCESS') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if rush.actor_has_application_conflict(target_application.id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not rush.document_is_attached(target_application.id, 'RESUME', target_application.resume_storage_path) then
    raise exception 'resume not found' using errcode = 'P0002';
  end if;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, target_application.cycle_id, 'RESUME_VIEWED', 'Application', target_application.id);
  return target_application.resume_storage_path;
end;
$$;

CREATE OR REPLACE FUNCTION rush.authorize_screening_resume(target_assignment_id text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  actor uuid := rush.actor_id();
  v_application_id text;
  v_cycle_id text;
  v_path text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;

  select p.application_id, b.cycle_id
  into v_application_id, v_cycle_id
  from rush.screening_assignments a
  join rush.screening_packets p on p.id = a.packet_id
  join rush.screening_batches b on b.id = p.batch_id
  join rush.screening_reviewers sr on sr.batch_id = b.id and sr.reviewer_id = a.reviewer_id and sr.active
  where a.id = target_assignment_id
    and a.reviewer_id = actor
    and b.status = 'PUBLISHED'
    and a.status = 'ASSIGNED'
    and rush.is_eligible_screening_reviewer(b.cycle_id, actor);
  if v_application_id is null then
    raise exception 'assignment not found' using errcode = 'P0002';
  end if;

  select resume_storage_path into v_path
  from rush.applications
  where id = v_application_id;
  if not rush.document_is_attached(v_application_id, 'RESUME', v_path) then
    raise exception 'resume not found' using errcode = 'P0002';
  end if;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
  values (actor, v_cycle_id, 'SCREENING_RESUME_VIEWED', 'ScreeningAssignment', target_assignment_id);
  return v_path;
end;
$$;

CREATE OR REPLACE FUNCTION rush.authorize_headshot_access(target_application_id text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
       select 1 from rush.evaluation_assignments assignment
       where assignment.application_id = target_application.id and assignment.evaluator_id = actor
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
  if not rush.document_is_attached(target_application.id, 'HEADSHOT', target_application.headshot_storage_path) then
    raise exception 'headshot not found' using errcode = 'P0002';
  end if;

  return target_application.headshot_storage_path;
end;
$$;

CREATE OR REPLACE FUNCTION rush.my_ready_resume(target_path text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select jsonb_build_object(
    'documentId', d.id,
    'path', d.object_path,
    'filename', d.original_filename,
    'size', d.verified_size,
    'pageCount', d.page_count,
    'readyAt', d.ready_at
  )
  from rush.application_documents d
  join rush.documents catalog on catalog.id = 'resume:' || d.id
  where d.owner_user_id = rush.actor_id()
    and catalog.state in ('VALIDATED', 'ATTACHED')
    and (target_path is null or d.object_path = target_path)
  order by d.ready_at desc
  limit 1;
$$;

commit;
