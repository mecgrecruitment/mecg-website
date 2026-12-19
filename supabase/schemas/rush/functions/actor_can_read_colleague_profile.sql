CREATE OR REPLACE FUNCTION rush.actor_can_read_colleague_profile (
  target_user_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select exists (
    select 1
    from rush.profiles actor_profile
    join rush.memberships mine on mine.user_id = actor_profile.id
    join rush.memberships theirs on theirs.cycle_id = mine.cycle_id
    where actor_profile.id = rush.actor_id()
      and actor_profile.active
      and mine.active
      and theirs.user_id = target_user_id
      and theirs.active
      and (
        mine.role in ('BOARD','OWNER')
        or (
          mine.role in ('MEMBER','PANEL')
          and not exists (
            select 1
            from rush.memberships committee
            join rush.rush_cycles c on c.id = committee.cycle_id
            where committee.user_id = mine.user_id
              and committee.cycle_id = mine.cycle_id
              and committee.role = 'RECRUITMENT_COMMITTEE'
              and committee.active
              and c.status in ('CLOSED','ARCHIVED')
          )
        )
        or (
          mine.role = 'RECRUITMENT_COMMITTEE'
          and rush.has_cycle_capability(mine.cycle_id, 'CANDIDATE_ACCESS')
        )
      )
  );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_can_read_colleague_profile"(uuid) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_can_read_colleague_profile"(uuid) FROM PUBLIC;
