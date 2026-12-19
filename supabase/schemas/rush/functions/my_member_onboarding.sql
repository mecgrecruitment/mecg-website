CREATE OR REPLACE FUNCTION rush.my_member_onboarding()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'applicationId', i.application_id, 'key', i.item_key,
    'completedAt', i.completed_at, 'ownerName', owner.display_name,
    'contact', p.contact, 'cycleName', c.name
  ) order by a.offer_responded_at desc, case i.item_key when 'CONTACT_CONFIRMATION' then 1 when 'ORIENTATION' then 2 when 'COMMUNICATIONS_CHANNEL' then 3 when 'PROFILE_SETUP' then 4 else 5 end), '[]'::jsonb)
  from rush.member_onboarding_items i
  join rush.applications a on a.id=i.application_id and a.offer_response='ACCEPTED'
  join rush.pnms p on p.id=a.pnm_id and p.auth_user_id=rush.actor_id()
  join rush.rush_cycles c on c.id=a.cycle_id
  left join rush.profiles owner on owner.id=i.owner_id;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."my_member_onboarding"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."my_member_onboarding"() FROM PUBLIC;
