CREATE OR REPLACE FUNCTION rush.can_view_hash_live_split (
  target_cycle_id text
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  -- One observer is a member. Never grant a management role or open up
  -- committee-only ballots to give that account its private view.
  select (
    rush.has_cycle_role(target_cycle_id, array['OWNER','BOARD']::rush.member_role[])
    or (
      rush.has_cycle_role(target_cycle_id, array['MEMBER']::rush.member_role[])
      and coalesce(rush.current_hash_stage(target_cycle_id) in ('SPEED_DATING','GROUP_CASE','FINAL'), false)
    )
  ) and exists (
      select 1 from rush.hash_live_observers o
      join rush.profiles p on p.id = o.observer_id
      join rush.auth_identities i on i.app_user_id = p.id
      where o.observer_id = rush.actor_id() and p.active
        and i.issuer = 'https://clerk.mecgmichigan.com' and i.disabled_at is null
        and i.issuer = trim(trailing '/' from (auth.jwt() ->> 'iss'))
        and i.subject = (auth.jwt() ->> 'sub')
        and encode(sha256(convert_to(p.primary_email, 'UTF8')), 'hex') = o.email_sha256
    );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."can_view_hash_live_split"(text) TO "authenticated", "postgres";

REVOKE ALL ON FUNCTION "rush"."can_view_hash_live_split"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.can_view_hash_live_split(text) FROM service_role;
