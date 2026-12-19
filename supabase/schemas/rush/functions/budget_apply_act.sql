CREATE OR REPLACE FUNCTION rush.budget_apply_act (
  p_command_id        uuid,
  p_command           text,
  p_target_id         uuid,
  p_expected_revision integer,
  p_action            text,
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
  note text;
  paid date;
  keys text[];
  v_data jsonb;
begin
  if p_action is null or p_action not in ('WITHDRAW', 'APPROVE', 'DENY', 'MARK_PAID') then raise exception 'Unknown action' using errcode = '22023'; end if;
  if p_action = 'WITHDRAW' then
    if not rush.budget_is_member() then raise exception 'Active membership required' using errcode = '42501'; end if;
  elsif not rush.budget_is_board() then raise exception 'Board access required' using errcode = '42501';
  end if;
  if p_target_id is null or p_expected_revision is null or p_expected_revision < 1 then raise exception 'Invalid revision' using errcode = '22023'; end if;
  keys := case p_action when 'WITHDRAW' then '{}'::text[] when 'MARK_PAID' then array['paidOn', 'paymentNote'] else array['note'] end;
  if jsonb_typeof(p_payload) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k where k <> all (keys))
     or (select count(*) from jsonb_object_keys(p_payload)) <> cardinality(keys) then
    raise exception 'Invalid form' using errcode = '22023'; end if;
  if p_action in ('APPROVE', 'DENY') then
    if jsonb_typeof(p_payload->'note') is distinct from 'string' or char_length(p_payload->>'note') > 1000 or p_payload->>'note' ~ '^\s|\s$' then
      raise exception 'Shorten the note to 1,000 characters' using errcode = '22023'; end if;
    note := p_payload->>'note';
    if p_action = 'DENY' and note = '' then raise exception 'Say why the request is denied' using errcode = '22023'; end if;
  elsif p_action = 'MARK_PAID' then
    if jsonb_typeof(p_payload->'paidOn') is distinct from 'string' or p_payload->>'paidOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Give the date it was paid' using errcode = '22023'; end if;
    begin paid := (p_payload->>'paidOn')::date;
    exception when others then raise exception 'Give the date it was paid' using errcode = '22023';
    end;
    if jsonb_typeof(p_payload->'paymentNote') is distinct from 'string' or char_length(p_payload->>'paymentNote') > 200 or p_payload->>'paymentNote' ~ '^\s|\s$' then
      raise exception 'Shorten the payment note to 200 characters' using errcode = '22023'; end if;
  end if;

  select * into old from rush.budget_requests where id = p_target_id for update;
  if not found or (p_action = 'WITHDRAW' and old.requester_id is distinct from actor) then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if p_action <> 'WITHDRAW' and old.requester_id is not distinct from actor then
    raise exception 'Another board member has to act on your own request' using errcode = '42501'; end if;
  if old.revision <> p_expected_revision then
    raise exception 'This request changed since you opened it.' using errcode = '40001', detail = rush.budget_request_json(old)::text;
  end if;
  if (p_action = 'WITHDRAW' and old.status not in ('SUBMITTED', 'APPROVED'))
     or (p_action in ('APPROVE', 'DENY') and old.status <> 'SUBMITTED')
     or (p_action = 'MARK_PAID' and old.status <> 'APPROVED') then
    raise exception 'This request is % and cannot take that step.', lower(old.status) using errcode = 'P0001'; end if;

  if p_action = 'WITHDRAW' then
    update rush.budget_requests set status = 'WITHDRAWN', revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  elsif p_action in ('APPROVE', 'DENY') then
    update rush.budget_requests set status = case p_action when 'APPROVE' then 'APPROVED' else 'DENIED' end, decision_note = note, decided_at = now(), decided_by = actor,
      revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  else
    update rush.budget_requests set status = 'PAID', paid_on = paid, payment_note = p_payload->>'paymentNote', paid_recorded_at = now(), paid_recorded_by = actor,
      revision = revision + 1, updated_at = now(), updated_by = actor
      where id = p_target_id returning * into r;
  end if;
  -- Ids, state names and amounts only: never the title, notes, receipt link or notes on the decision or payment.
  v_data := jsonb_build_object('kind', r.kind, 'category', r.category, 'amountCents', r.amount_cents, 'fromStatus', old.status, 'status', r.status,
    'paidOn', r.paid_on, 'revision', r.revision);
  insert into rush.audit_events (actor_id, action, resource, resource_id, metadata)
  values (actor, case p_action when 'WITHDRAW' then 'BUDGET_REQUEST_WITHDRAWN' when 'APPROVE' then 'BUDGET_REQUEST_APPROVED' when 'DENY' then 'BUDGET_REQUEST_DENIED' else 'BUDGET_REQUEST_PAID' end,
    'BudgetRequest', r.id::text, v_data);
  perform rush.kernel_emit(p_command_id, p_command, 'budget_request', r.id::text,
    case p_action when 'WITHDRAW' then 'budget.request_withdrawn' when 'APPROVE' then 'budget.request_approved' when 'DENY' then 'budget.request_denied' else 'budget.request_paid' end,
    v_data);
  return rush.budget_request_json(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."budget_apply_act"(uuid, text, uuid, integer, text, jsonb) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."budget_apply_act"(uuid, text, uuid, integer, text, jsonb) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.budget_apply_act(uuid, text, uuid, integer, text, jsonb) FROM authenticated;
