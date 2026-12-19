CREATE OR REPLACE FUNCTION rush.offer_apply_respond (
  p_command_id        uuid,
  p_command           text,
  p_application_id    text,
  p_accept            boolean,
  p_enforce           boolean,
  p_expected_response text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
  v_app rush.applications%rowtype;
  v_response text;
  v_created integer := 0;
  v_snapshot jsonb;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if p_accept is null then raise exception 'response required' using errcode = '22023'; end if;
  select a.* into v_app from rush.applications a where a.id = p_application_id for update;
  -- Someone else's application is reported as missing so ids cannot be probed.
  if v_app.id is null or not exists (select 1 from rush.pnms p where p.id = v_app.pnm_id and p.auth_user_id = v_actor) then
    raise exception 'no offer' using errcode = 'P0002';
  end if;
  if v_app.status <> 'OFFERED' or not exists (
       select 1 from rush.decisions d where d.application_id = v_app.id and d.outcome = 'OFFER' and d.status = 'RELEASED') then
    perform rush.decision_rule('NO_OFFER');
  end if;
  v_snapshot := jsonb_build_object('applicationId', v_app.id, 'response', v_app.offer_response,
    'respondedAt', v_app.offer_responded_at, 'expiresAt', v_app.offer_expires_at,
    'expired', v_app.offer_response is null and v_app.offer_expires_at is not null and v_app.offer_expires_at <= now());
  if p_enforce and v_app.offer_response is distinct from p_expected_response then
    raise exception 'This offer changed since you opened it.' using errcode = '40001', detail = v_snapshot::text;
  end if;
  if v_app.offer_response is not null then perform rush.decision_rule('OFFER_ALREADY_ANSWERED'); end if;
  if v_app.offer_expires_at is not null and v_app.offer_expires_at <= now() then perform rush.decision_rule('OFFER_EXPIRED'); end if;

  v_response := case when p_accept then 'ACCEPTED' else 'DECLINED' end;
  update rush.applications a set offer_response = v_response, offer_responded_at = now() where a.id = v_app.id;
  if p_accept then
    -- Accepting does not make anyone a member: the Board does that when it is
    -- ready. The five handoff items are created once (primary key per item).
    insert into rush.member_onboarding_items (application_id, item_key)
    select v_app.id, k from unnest(array['CONTACT_CONFIRMATION', 'ORIENTATION', 'COMMUNICATIONS_CHANNEL', 'PROFILE_SETUP', 'BOARD_HANDOFF']) k
    on conflict (application_id, item_key) do nothing;
    get diagnostics v_created = row_count;
  end if;
  insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id, metadata)
  values (v_actor, v_app.cycle_id, 'OFFER_RESPONSE', 'Application', v_app.id, jsonb_build_object('response', v_response));
  perform rush.kernel_emit(p_command_id, p_command, 'application', v_app.id,
    case when p_accept then 'offer.accepted' else 'offer.declined' end,
    jsonb_build_object('onboardingItemsCreated', v_created), v_app.cycle_id);
  return jsonb_build_object('applicationId', v_app.id, 'response', v_response, 'respondedAt', now(),
    'expiresAt', v_app.offer_expires_at, 'expired', false, 'onboardingItemsCreated', v_created);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."offer_apply_respond"(uuid, text, text, boolean, boolean, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."offer_apply_respond"(uuid, text, text, boolean, boolean, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.offer_apply_respond(uuid, text, text, boolean, boolean, text) FROM authenticated;
