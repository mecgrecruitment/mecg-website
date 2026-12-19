CREATE OR REPLACE FUNCTION rush.budget_apply_save (
  p_command_id        uuid,
  p_command           text,
  p_target_id         uuid,
  p_expected_revision integer,
  p_payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  old rush.budget_requests%rowtype;
  r rush.budget_requests%rowtype;
  spent date;
  amount integer;
  changed text[] := '{}';
  v_data jsonb;
begin
  if not rush.budget_is_member() then raise exception 'Active membership required' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or (p_target_id is null and p_expected_revision <> 0)
     or (p_target_id is not null and p_expected_revision < 1) then
    raise exception 'Invalid revision' using errcode = '22023'; end if;
  if jsonb_typeof(p_payload) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k where k not in ('kind', 'title', 'category', 'amountCents', 'spentOn', 'receiptUrl', 'notes'))
     or (select count(*) from jsonb_object_keys(p_payload)) <> 7 then
    raise exception 'Invalid request form' using errcode = '22023'; end if;
  -- CASE keeps the cast behind the shape check; OR does not fix evaluation order.
  if (case when jsonb_typeof(p_payload->'amountCents') = 'number' and (p_payload->'amountCents')::text ~ '^[0-9]{1,7}$'
        then (p_payload->'amountCents')::text::integer not between 1 and 1000000 else true end) then
    raise exception 'Give an amount from $0.01 to $10,000.00' using errcode = '22023'; end if;
  amount := (p_payload->'amountCents')::text::integer;
  if jsonb_typeof(p_payload->'spentOn') = 'string' then
    if p_payload->>'spentOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Check the date' using errcode = '22023'; end if;
    begin spent := (p_payload->>'spentOn')::date;
    exception when others then raise exception 'Check the date' using errcode = '22023';
    end;
  elsif jsonb_typeof(p_payload->'spentOn') is distinct from 'null' then
    raise exception 'Check the date' using errcode = '22023';
  end if;
  if coalesce(p_payload->>'kind', '') not in ('REIMBURSEMENT', 'PURCHASE')
     or jsonb_typeof(p_payload->'title') is distinct from 'string' or char_length(p_payload->>'title') not between 1 and 200 or p_payload->>'title' ~ '^\s|\s$'
     or coalesce(p_payload->>'category', '') not in ('EVENTS', 'RECRUITMENT', 'CLIENT_WORK', 'MARKETING', 'OPERATIONS', 'OTHER')
     or jsonb_typeof(p_payload->'notes') is distinct from 'string' or char_length(p_payload->>'notes') > 2000 or p_payload->>'notes' ~ '^\s|\s$'
     or jsonb_typeof(p_payload->'receiptUrl') is distinct from 'string'
     or (p_payload->>'receiptUrl' <> '' and (char_length(p_payload->>'receiptUrl') > 500 or p_payload->>'receiptUrl' !~ '^https://[^[:space:]]+$')) then
    raise exception 'Check the request fields' using errcode = '22023'; end if;
  if p_payload->>'kind' = 'REIMBURSEMENT' and spent is null then
    raise exception 'Give the date you spent the money' using errcode = '22023'; end if;

  if p_target_id is null then
    insert into rush.budget_requests (requester_id, kind, title, category, amount_cents, spent_on, receipt_url, notes, updated_by)
    values (actor, p_payload->>'kind', p_payload->>'title', p_payload->>'category', amount, spent, p_payload->>'receiptUrl', p_payload->>'notes', actor)
    returning * into r;
    v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'status', r.status,
      'hasReceipt', r.receipt_url <> '', 'revision', r.revision);
    -- Legacy audit trail kept until audit_events is retired.
    insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
    values (actor, 'BUDGET_REQUEST_SUBMITTED', 'BudgetRequest', r.id::text, v_data);
    perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text, 'budget.request_submitted', v_data);
    return rush.budget_request_json(r);
  end if;

  select * into old from rush.budget_requests where id = p_target_id for update;
  -- Someone else's request is reported as missing so ids cannot be probed.
  if not found or old.requester_id is distinct from actor then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if old.revision <> p_expected_revision then
    raise exception 'This request changed since you opened it.' using errcode = '40001', detail = rush.budget_request_json(old)::text;
  end if;
  if old.kind <> p_payload->>'kind' then changed := array_append(changed, 'kind'); end if;
  if old.title <> p_payload->>'title' then changed := array_append(changed, 'title'); end if;
  if old.category <> p_payload->>'category' then changed := array_append(changed, 'category'); end if;
  if old.amount_cents <> amount then changed := array_append(changed, 'amountCents'); end if;
  if old.spent_on is distinct from spent then changed := array_append(changed, 'spentOn'); end if;
  if old.receipt_url <> p_payload->>'receiptUrl' then changed := array_append(changed, 'receiptUrl'); end if;
  if old.notes <> p_payload->>'notes' then changed := array_append(changed, 'notes'); end if;
  -- Saving an unchanged form is not a new revision and leaves no event.
  if cardinality(changed) = 0 then return rush.budget_request_json(old); end if;
  if old.status = 'APPROVED' and changed <> array['receiptUrl'] then
    raise exception 'This request is approved. Only its receipt link can change.' using errcode = 'P0001'; end if;
  if old.status not in ('SUBMITTED', 'APPROVED') then
    raise exception 'This request is closed and can no longer change.' using errcode = 'P0001'; end if;
  update rush.budget_requests set kind = p_payload->>'kind', title = p_payload->>'title', category = p_payload->>'category', amount_cents = amount,
    spent_on = spent, receipt_url = p_payload->>'receiptUrl', notes = p_payload->>'notes', revision = revision + 1, updated_at = now(), updated_by = actor
    where id = p_target_id returning * into r;
  v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'status', r.status,
    'hasReceipt', r.receipt_url <> '', 'revision', r.revision, 'changed', to_jsonb(changed));
  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, 'BUDGET_REQUEST_UPDATED', 'BudgetRequest', r.id::text, v_data);
  perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text, 'budget.request_updated', v_data);
  return rush.budget_request_json(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."budget_apply_save"(uuid, text, uuid, integer, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."budget_apply_save"(uuid, text, uuid, integer, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.budget_apply_save(uuid, text, uuid, integer, jsonb) FROM authenticated;
