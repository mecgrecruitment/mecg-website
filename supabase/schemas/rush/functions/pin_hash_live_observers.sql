CREATE OR REPLACE FUNCTION rush.pin_hash_live_observers()
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
  update rush.hash_live_observers o set observer_id = matched.id
  from (
    select seat.seat, (array_agg(p.id))[1] as id
    from rush.hash_live_observers seat
    join rush.profiles p on encode(sha256(convert_to(p.primary_email, 'UTF8')), 'hex') = seat.email_sha256
    where p.active and exists (
      select 1 from rush.auth_identities i where i.app_user_id = p.id
        and i.issuer = 'https://clerk.mecgmichigan.com' and i.disabled_at is null
    )
    group by seat.seat having count(*) = 1
  ) matched
  where o.seat = matched.seat and o.observer_id is null;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."pin_hash_live_observers"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."pin_hash_live_observers"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.pin_hash_live_observers() FROM authenticated;

REVOKE ALL ON FUNCTION rush.pin_hash_live_observers() FROM service_role;
