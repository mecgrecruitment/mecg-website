CREATE OR REPLACE FUNCTION rush.actor_readable_colleague_ids()
  RETURNS SETOF uuid
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  ROWS 128
  SET search_path TO ''
  AS $function$
  select theirs.user_id
  from rush.profiles actor_profile
  join rush.memberships mine on mine.user_id = actor_profile.id
  join rush.memberships theirs on theirs.cycle_id = mine.cycle_id
  where actor_profile.id = (select rush.actor_id())
    and actor_profile.active
    and mine.active
    and theirs.active
    and (
      mine.role in ('BOARD', 'OWNER')
      or (
        mine.role in ('MEMBER', 'PANEL')
        and not exists (
          select 1
          from rush.memberships committee
          join rush.rush_cycles c on c.id = committee.cycle_id
          where committee.user_id = mine.user_id
            and committee.cycle_id = mine.cycle_id
            and committee.role = 'RECRUITMENT_COMMITTEE'
            and committee.active
            and c.status in ('CLOSED', 'ARCHIVED')
        )
      )
      or (
        mine.role = 'RECRUITMENT_COMMITTEE'
        and mine.cycle_id in (select rush.actor_cycles_with_capability('CANDIDATE_ACCESS'))
      )
    );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."actor_readable_colleague_ids"() TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."actor_readable_colleague_ids"() FROM PUBLIC;
