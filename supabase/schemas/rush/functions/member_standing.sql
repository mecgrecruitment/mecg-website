CREATE OR REPLACE FUNCTION rush.member_standing (
  target_cycle_id text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
 if target_cycle_id is null or not rush.standing_is_board(target_cycle_id) then
  raise exception 'Board access required' using errcode='42501'; end if;
 return jsonb_build_object(
  'cycleId',target_cycle_id,
  'thresholds',rush.standing_thresholds_json(target_cycle_id),
  'members',coalesce((
   with held as (
    select e.id, e.checkin_closes_at from rush.events e
    where e.cycle_id=target_cycle_id and e.status in ('PUBLISHED','CLOSED') and e.checkin_closes_at<=now()),
   people as (
    select p.id, p.display_name, array_agg(distinct m.role::text order by m.role::text) as roles, min(m.created_at) as joined_at
    from rush.memberships m join rush.profiles p on p.id=m.user_id
    where m.cycle_id=target_cycle_id and m.active and p.active
    group by p.id, p.display_name
    having bool_or(m.role<>'PANEL')),
   onboarding as (
    select distinct on (pn.auth_user_id) pn.auth_user_id as user_id, a.id as application_id
    from rush.applications a join rush.pnms pn on pn.id=a.pnm_id
    where a.cycle_id=target_cycle_id and a.offer_response='ACCEPTED' and pn.auth_user_id is not null
     and exists(select 1 from rush.member_onboarding_items i where i.application_id=a.id)
    order by pn.auth_user_id, a.offer_responded_at desc nulls last, a.id)
   select jsonb_agg(jsonb_build_object(
    'userId',pe.id,'name',pe.display_name,'roles',to_jsonb(pe.roles),
    'eventsAttended',(select count(*) from rush.member_checkins mc join held h on h.id=mc.event_id where mc.member_id=pe.id and h.checkin_closes_at>pe.joined_at),
    'eventsHeld',(select count(*) from held h where h.checkin_closes_at>pe.joined_at),
    'projects',(select count(*) from rush.project_members pm where pm.user_id=pe.id),
    'onboardingDone',case when o.application_id is null then null else ob.done end,
    'onboardingTotal',case when o.application_id is null then null else ob.total end)
    order by pe.display_name, pe.id)
   from people pe left join onboarding o on o.user_id=pe.id
   left join lateral (select count(*) filter (where i.completed_at is not null) as done, count(*) as total
    from rush.member_onboarding_items i where i.application_id=o.application_id) ob on true),'[]'::jsonb));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."member_standing"(text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."member_standing"(text) FROM PUBLIC;
