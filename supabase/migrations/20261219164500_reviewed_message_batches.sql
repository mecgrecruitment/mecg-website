-- One claim per reviewed send, scoped to its actor. The immutable review ID
-- guards against a second submit, even when an HTTP response is lost. Keep
-- aggregate counts only. Subjects and addresses stay in the existing log.
create function rush.claim_message_send(target_cycle_id text, review_id uuid, recipient_count integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := rush.actor_id();
begin
  if actor is null or rush.has_cycle_capability(target_cycle_id, 'APPLICANT_OPERATIONS') is not true then
    raise exception 'Recruitment access required' using errcode = '42501';
  end if;
  if review_id is null or recipient_count is null or recipient_count not between 1 and 300 then
    raise exception 'Invalid message review' using errcode = '22023';
  end if;
  insert into rush.mutation_receipts(actor_id, mutation_key, operation, result)
    values (actor, 'message:' || review_id::text, 'BULK_MESSAGE',
      jsonb_build_object('cycleId', target_cycle_id, 'total', recipient_count, 'recorded', 0, 'accepted', 0))
    on conflict (actor_id, mutation_key) do nothing;
  return found;
end;
$$;

-- A batch and its progress commit together. Reuse the dossier log's checks
-- and require contiguous batches so a stale response cannot advance progress.
create function rush.record_message_batch(
  target_cycle_id text, review_id uuid, start_offset integer, message_subject text, outcomes jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := rush.actor_id();
  previous jsonb;
  entry jsonb;
  accepted_count integer := 0;
  batch_size integer;
begin
  if actor is null or rush.has_cycle_capability(target_cycle_id, 'APPLICANT_OPERATIONS') is not true then
    raise exception 'Recruitment access required' using errcode = '42501';
  end if;
  if jsonb_typeof(outcomes) is distinct from 'array'
    or coalesce(char_length(trim(message_subject)), 0) not between 1 and 200 then
    raise exception 'Invalid batch' using errcode = '22023';
  end if;
  batch_size := jsonb_array_length(outcomes);
  if batch_size not between 1 and 100
     or batch_size <> (select count(distinct e->>'id') from jsonb_array_elements(outcomes) e) then
    raise exception 'Invalid batch size or duplicate application' using errcode = '22023';
  end if;
  select result into previous from rush.mutation_receipts
  where actor_id = actor and mutation_key = 'message:' || review_id::text and operation = 'BULK_MESSAGE'
    and result->>'cycleId' = target_cycle_id for update;
  if previous is null or start_offset is distinct from (previous->>'recorded')::integer
     or start_offset + batch_size > (previous->>'total')::integer then
    raise exception 'Message receipt changed' using errcode = '55000';
  end if;
  for entry in select value from jsonb_array_elements(outcomes) loop
    if jsonb_typeof(entry->'accepted') is distinct from 'boolean'
       or jsonb_typeof(entry->'recipient') is distinct from 'string'
       or not exists (select 1 from rush.applications a where a.id = entry->>'id' and a.cycle_id = target_cycle_id) then
      raise exception 'Invalid outcome' using errcode = '22023';
    end if;
    perform rush.log_message(entry->>'id', 'BULK', entry->>'recipient', message_subject, (entry->>'accepted')::boolean);
    if (entry->>'accepted')::boolean then accepted_count := accepted_count + 1; end if;
  end loop;
  update rush.mutation_receipts set result = previous || jsonb_build_object(
      'recorded', start_offset + batch_size, 'accepted', (previous->>'accepted')::integer + accepted_count)
    where actor_id = actor and mutation_key = 'message:' || review_id::text
    returning result into previous;
  return previous;
end;
$$;
revoke all on function rush.claim_message_send(text,uuid,integer), rush.record_message_batch(text,uuid,integer,text,jsonb)
  from public, anon, service_role;
grant execute on function rush.claim_message_send(text,uuid,integer), rush.record_message_batch(text,uuid,integer,text,jsonb)
  to authenticated;
