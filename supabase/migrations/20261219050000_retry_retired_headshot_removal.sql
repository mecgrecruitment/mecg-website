begin;

-- Queue only new, explicit retirements. Existing catalogue rows and their
-- objects are left for operator reconciliation.
create function rush.queue_retired_headshot_removal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform rush.job_enqueue(
    'storage.headshot_cleanup',
    jsonb_build_object('document_id', new.id, 'cycle_id', new.cycle_id),
    null,
    'headshot-cleanup:' || rush.kernel_input_hash(to_jsonb(new.id))
  );
  return new;
end;
$$;

create trigger queue_retired_headshot_removal after update of state on rush.documents
for each row when (
  new.kind = 'HEADSHOT' and new.state in ('REJECTED', 'SUPERSEDED')
  and old.state is distinct from new.state
) execute function rush.queue_retired_headshot_removal();

-- An API call cannot revive a retired reservation, and database writes through
-- the application's compatibility pointer must follow the same invariant.
create function rush.prevent_retired_headshot_reattach()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'headshot upload is no longer pending' using errcode = '55000';
end;
$$;

create trigger prevent_retired_headshot_reattach before update of state on rush.documents
for each row when (
  old.kind = 'HEADSHOT' and old.state in ('REJECTED', 'SUPERSEDED', 'PURGED')
  and new.state in ('UPLOADING', 'VALIDATED', 'ATTACHED')
) execute function rush.prevent_retired_headshot_reattach();

-- The worker receives a path only for its own active lease and a retired
-- catalogue record that is no longer referenced by an application.
create function rush.headshot_cleanup_target(p_job_id uuid, p_lease_token uuid)
returns text language sql stable security definer set search_path = '' as $$
  select d.object_path
  from rush.job j
  join rush.documents d on d.id = j.payload->>'document_id' and d.cycle_id = j.payload->>'cycle_id'
  where j.id = p_job_id and j.kind = 'storage.headshot_cleanup'
    and j.status = 'RUNNING' and j.lease_token = p_lease_token and j.lease_until > now()
    and d.kind = 'HEADSHOT' and d.state in ('REJECTED', 'SUPERSEDED')
    and not exists (select 1 from rush.applications a where a.headshot_storage_path = d.object_path);
$$;

-- A lost acknowledgement can be replayed after another worker confirmed removal.
create or replace function rush.confirm_headshot_removal(target_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from storage.objects o where o.bucket_id = 'candidate-photos' and o.name = target_path)
     or exists (select 1 from rush.applications a where a.headshot_storage_path = target_path) then
    return false;
  end if;
  update rush.documents d set state = 'PURGED'
  where d.kind = 'HEADSHOT' and d.object_path = target_path and d.state in ('REJECTED', 'SUPERSEDED');
  return found or exists (
    select 1 from rush.documents d where d.kind = 'HEADSHOT' and d.object_path = target_path and d.state = 'PURGED'
  );
end;
$$;

revoke all on function rush.queue_retired_headshot_removal(), rush.prevent_retired_headshot_reattach(),
  rush.headshot_cleanup_target(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function rush.headshot_cleanup_target(uuid, uuid) to service_role;

commit;
