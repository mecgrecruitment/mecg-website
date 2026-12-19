CREATE OR REPLACE FUNCTION rush.set_my_onboarding_item (
  target_application_id text,
  target_item_key       text,
  complete              boolean
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); app_row rush.applications%rowtype; changed_count integer;
begin
  if complete is null then raise exception 'completion required' using errcode='22023'; end if;
  if target_item_key not in ('CONTACT_CONFIRMATION','ORIENTATION','COMMUNICATIONS_CHANNEL','PROFILE_SETUP','BOARD_HANDOFF') then raise exception 'invalid onboarding item' using errcode='22023'; end if;
  if actor is null then raise exception 'unauthorized' using errcode='42501'; end if;
  if target_item_key not in ('CONTACT_CONFIRMATION','PROFILE_SETUP') then raise exception 'board action required' using errcode='42501'; end if;
  select a.* into app_row from rush.applications a join rush.pnms p on p.id=a.pnm_id where a.id=target_application_id and p.auth_user_id=actor for update of a;
  if app_row.id is null or app_row.offer_response<>'ACCEPTED' then raise exception 'accepted offer required' using errcode='42501'; end if;
  update rush.member_onboarding_items set completed_at=case when complete then now() else null end,completed_by=case when complete then actor else null end,updated_at=now()
  where application_id=app_row.id and item_key=target_item_key and (completed_at is not null) is distinct from complete;
  get diagnostics changed_count = row_count;
  if changed_count > 0 then insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,app_row.cycle_id,'ONBOARDING_ITEM_SET','MemberOnboarding',app_row.id,jsonb_build_object('itemKey',target_item_key,'complete',complete,'source','APPLICANT')); end if;
  return changed_count > 0;
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_my_onboarding_item"(text, text, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_my_onboarding_item"(text, text, boolean) FROM PUBLIC;
