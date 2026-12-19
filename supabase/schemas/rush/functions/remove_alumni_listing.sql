CREATE OR REPLACE FUNCTION rush.remove_alumni_listing (
  target_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
 actor uuid := rush.actor_id();
 r rush.alumni_listings%rowtype;
begin
 if actor is null or not exists(select 1 from rush.profiles p where p.id=actor) then
  raise exception 'Sign in to remove your listing' using errcode='42501'; end if;
 if target_id is null then
  delete from rush.alumni_listings where profile_id=actor returning * into r;
  if not found then return false; end if;
 else
  select * into r from rush.alumni_listings where id=target_id for update;
  if not found or (r.profile_id<>actor and not rush.alumni_is_board()) then
   raise exception 'Listing not found' using errcode='P0002'; end if;
  delete from rush.alumni_listings where id=target_id;
 end if;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'ALUMNI_LISTING_REMOVED','AlumniListing',r.id::text,
  jsonb_build_object('byOwner',r.profile_id=actor,'shared',to_jsonb(rush.alumni_shared_fields(r)),'revision',r.revision));
 return true;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."remove_alumni_listing"(uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."remove_alumni_listing"(uuid) FROM PUBLIC;
