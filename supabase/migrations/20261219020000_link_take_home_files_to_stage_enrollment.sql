-- Enable private evidence reads for explicitly enrolled take-home work.
-- This migration does not configure a stage or open applicant intake.
begin;

insert into storage.buckets (id, name, public)
values ('take-home', 'take-home', false)
on conflict (id) do update set public = false;

alter table rush.documents
  add column stage_enrollment_id text references rush.round_participations(id) deferrable initially deferred,
  add column file_name text,
  add constraint take_home_document_scope check (
    kind <> 'TAKE_HOME' or (
      stage_enrollment_id is not null and application_id is not null
      and file_name is not null and char_length(btrim(file_name)) between 1 and 255
    )
  ),
  add constraint take_home_document_enrollment_kind check (
    stage_enrollment_id is null or kind = 'TAKE_HOME'
  );

create index take_home_documents_by_enrollment on rush.documents (stage_enrollment_id, id)
where kind = 'TAKE_HOME' and state = 'ATTACHED';

create function rush.assert_take_home_document_scope()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1
  from rush.round_participations enrollment
  join rush.rounds stage on stage.id = enrollment.round_id and stage.kind = 'TAKE_HOME'
  join rush.applications application on application.id = enrollment.application_id
    and application.cycle_id = stage.cycle_id
  where enrollment.id = new.stage_enrollment_id
    and application.id = new.application_id and application.cycle_id = new.cycle_id
  for share of enrollment, stage, application;
  if not found then
    raise exception 'take-home document must belong to the application’s stage enrollment' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger check_take_home_document_scope
before insert or update of kind, stage_enrollment_id, application_id, cycle_id on rush.documents
for each row when (new.kind = 'TAKE_HOME')
execute function rush.assert_take_home_document_scope();

-- List metadata without object keys. Listing and downloading each check the
-- current reviewer, stage and enrollment before authorizing a file.
create function rush.take_home_review_files(
  target_assignment_id text, target_document_id text default null
) returns setof rush.documents
language plpgsql stable security definer set search_path = ''
as $$
declare
  enrollment_id text;
  enrolled_application_id text;
  enrolled_cycle_id text;
begin
  perform rush.assert_evaluation_draft_access(target_assignment_id, false);

  select enrollment.id, assignment.application_id, stage.cycle_id
  into enrollment_id, enrolled_application_id, enrolled_cycle_id
  from rush.evaluation_assignments assignment
  join rush.rounds stage on stage.id = assignment.round_id
  join rush.round_participations enrollment on enrollment.round_id = stage.id
    and enrollment.application_id = assignment.application_id
  where assignment.id = target_assignment_id
    and assignment.evaluator_id = rush.actor_id()
    and assignment.status in ('ASSIGNED', 'IN_PROGRESS')
    and stage.kind = 'TAKE_HOME' and stage.status = 'ACTIVE'
    and (stage.closes_at is null or stage.closes_at >= statement_timestamp());

  if not found then
    raise exception 'take-home review is unavailable' using errcode = 'P0002';
  end if;

  return query select d.* from rush.documents d
  where d.stage_enrollment_id = enrollment_id and d.kind = 'TAKE_HOME' and d.state = 'ATTACHED'
    and d.application_id = enrolled_application_id and d.cycle_id = enrolled_cycle_id
    and (target_document_id is null or d.id = target_document_id)
  order by d.file_name, d.id;
end;
$$;

create function rush.list_take_home_review_files(target_assignment_id text)
returns table (document_id text, file_name text)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.file_name from rush.take_home_review_files(target_assignment_id) d;
$$;

create function rush.authorize_take_home_review_file(target_assignment_id text, target_document_id text)
returns table (object_path text, file_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  authorized rush.documents%rowtype;
begin
  if target_document_id is null then
    raise exception 'submission file not found' using errcode = 'P0002';
  end if;
  select * into authorized from rush.take_home_review_files(target_assignment_id, target_document_id);
  if not found then
    raise exception 'submission file not found' using errcode = 'P0002';
  end if;

  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (rush.actor_id(), authorized.cycle_id, 'TAKE_HOME_FILE_VIEWED', 'Document', authorized.id,
    jsonb_build_object('assignmentId', target_assignment_id));
  return query select authorized.object_path, authorized.file_name;
end;
$$;

revoke all on function rush.assert_take_home_document_scope(), rush.take_home_review_files(text, text),
  rush.list_take_home_review_files(text), rush.authorize_take_home_review_file(text, text)
  from public, anon, authenticated, service_role;
grant execute on function rush.list_take_home_review_files(text), rush.authorize_take_home_review_file(text, text)
  to authenticated, service_role;

commit;
