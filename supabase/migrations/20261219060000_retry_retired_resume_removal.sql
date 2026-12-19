begin;

-- A pending resume can mint a signed upload URL for its first hour. Storage
-- accepts a signed upload for two hours and an in-flight upload can finish
-- later. The fourth hour gives ongoing uploads time to finish before cleanup.
create function rush.resume_cleanup_due(p_created_at timestamptz)
returns timestamptz language sql stable strict set search_path = '' as $$
  select p_created_at + interval '4 hours';
$$;

create function rush.queue_retired_resume_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform rush.job_enqueue(
    'storage.resume_cleanup',
    jsonb_build_object('document_id', new.id, 'cycle_id', new.cycle_id),
    rush.resume_cleanup_due(new.created_at),
    'resume-cleanup:' || rush.kernel_input_hash(to_jsonb(new.id))
  );
  return new;
end;
$$;

-- The fixed legacy resume.pdf path is outside this queue. Only the new
-- per-upload paths are unique to one upload and can be retired permanently.
create trigger queue_retired_resume_removal after update of status on rush.application_documents
for each row when (
  new.status in ('REJECTED', 'SUPERSEDED') and old.status is distinct from new.status
  and split_part(new.object_path, '/', 3) = new.id || '.pdf'
) execute function rush.queue_retired_resume_removal();

create function rush.prevent_retired_resume_reattach()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'resume upload is no longer pending' using errcode = '55000';
end;
$$;

create trigger prevent_retired_resume_reattach before update of status on rush.application_documents
for each row when (
  old.status in ('REJECTED', 'SUPERSEDED', 'DELETED') and new.status in ('PENDING', 'READY', 'ATTACHED')
  and split_part(old.object_path, '/', 3) = old.id || '.pdf'
) execute function rush.prevent_retired_resume_reattach();

create function rush.resume_cleanup_target(p_job_id uuid, p_lease_token uuid)
returns text language sql stable security definer set search_path = '' as $$
  select d.object_path
  from rush.job j
  join rush.application_documents d on d.id = j.payload->>'document_id' and d.cycle_id = j.payload->>'cycle_id'
  where j.id = p_job_id and j.kind = 'storage.resume_cleanup'
    and j.status = 'RUNNING' and j.lease_token = p_lease_token and j.lease_until > now()
    and d.status in ('REJECTED', 'SUPERSEDED') and rush.resume_cleanup_due(d.created_at) <= now()
    and split_part(d.object_path, '/', 3) = d.id || '.pdf'
    and not exists (select 1 from rush.applications a where a.resume_storage_path = d.object_path);
$$;

-- Keep the legacy row and the canonical catalogue in sync through the existing
-- trigger. Recording a purge requires evidence that the object is gone.
create function rush.confirm_resume_removal(target_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'resumes' and o.name = target_path)
     or exists (select 1 from rush.applications a where a.resume_storage_path = target_path) then
    return false;
  end if;
  update rush.application_documents d set status = 'DELETED', deleted_at = now()
  where d.object_path = target_path and d.status in ('REJECTED', 'SUPERSEDED')
    and rush.resume_cleanup_due(d.created_at) <= now()
    and split_part(d.object_path, '/', 3) = d.id || '.pdf';
  return found or exists (
    select 1 from rush.application_documents d where d.object_path = target_path
      and d.status = 'DELETED' and split_part(d.object_path, '/', 3) = d.id || '.pdf'
  );
end;
$$;

revoke all on function rush.resume_cleanup_due(timestamptz), rush.queue_retired_resume_removal(),
  rush.prevent_retired_resume_reattach(), rush.resume_cleanup_target(uuid, uuid), rush.confirm_resume_removal(text)
from public, anon, authenticated, service_role;
grant execute on function rush.resume_cleanup_target(uuid, uuid), rush.confirm_resume_removal(text) to service_role;

commit;
