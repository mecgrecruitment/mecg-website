CREATE OR REPLACE FUNCTION rush.cycle_member_onboarding (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if not rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) then raise exception 'forbidden' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId', i.application_id, 'applicantName', p.name, 'contact', p.contact,
    'key', i.item_key, 'ownerId', i.owner_id, 'ownerName', owner.display_name,
    'completedAt', i.completed_at, 'completedByName', completer.display_name
  ) order by p.name,case i.item_key when 'CONTACT_CONFIRMATION' then 1 when 'ORIENTATION' then 2 when 'COMMUNICATIONS_CHANNEL' then 3 when 'PROFILE_SETUP' then 4 else 5 end), '[]'::jsonb)
  from rush.member_onboarding_items i
  join rush.applications a on a.id=i.application_id and a.cycle_id=target_cycle_id and a.offer_response='ACCEPTED'
  join rush.pnms p on p.id=a.pnm_id
  left join rush.profiles owner on owner.id=i.owner_id
  left join rush.profiles completer on completer.id=i.completed_by);
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."cycle_member_onboarding"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cycle_member_onboarding"(text) FROM PUBLIC;
