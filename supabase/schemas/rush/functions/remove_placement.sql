CREATE OR REPLACE FUNCTION rush.remove_placement (
  target_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
 actor uuid := rush.actor_id();
 r rush.placements%rowtype;
begin
 if actor is null or not exists(select 1 from rush.profiles p where p.id=actor) then
  raise exception 'Sign in to remove an entry' using errcode='42501'; end if;
 if target_id is null then raise exception 'Invalid entry' using errcode='22023'; end if;
 select * into r from rush.placements where id=target_id for update;
 if not found or (r.profile_id is distinct from actor and not rush.alumni_is_board()) then
  raise exception 'Entry not found' using errcode='P0002'; end if;
 delete from rush.placements where id=target_id;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PLACEMENT_REMOVED','Placement',r.id::text,
  jsonb_build_object('boardEntry',r.profile_id is null,'byOwner',r.profile_id is not distinct from actor,'revision',r.revision));
 return true;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."remove_placement"(uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."remove_placement"(uuid) FROM PUBLIC;
