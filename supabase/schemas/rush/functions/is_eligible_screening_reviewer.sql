CREATE OR REPLACE FUNCTION rush.is_eligible_screening_reviewer (
  target_cycle_id text,
  target_user_id  uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
  select target_user_id is not null
    and exists (
      select 1
      from rush.profiles p
      where p.id = target_user_id
        and p.active
    )
    and exists (
      select 1
      from rush.memberships m
      where m.user_id = target_user_id
        and m.cycle_id = target_cycle_id
        and m.role in ('RECRUITMENT_COMMITTEE', 'BOARD', 'OWNER')
        and m.active
    )
    and not exists (
      select 1
      from rush.memberships m
      where m.user_id = target_user_id
        and m.cycle_id = target_cycle_id
        and m.role = 'PANEL'
        and m.active
    );
$function$;

GRANT EXECUTE ON FUNCTION "rush"."is_eligible_screening_reviewer"(text, uuid) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."is_eligible_screening_reviewer"(text, uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.is_eligible_screening_reviewer(text, uuid) FROM authenticated;
