CREATE OR REPLACE FUNCTION rush.save_application_draft_v2 (
  payload           jsonb,
  expected_revision uuid,
  mutation_id       uuid,
  cycle_id          text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  actor uuid := rush.actor_id();
  selected_cycle text;
  existing rush.applications%rowtype;
  saved_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if mutation_id is null or cycle_id is null then raise exception 'draft precondition required' using errcode = '22023'; end if;
  -- Serializes first saves before a person/application row exists. Row locks
  -- below also serialize this writer with submission, deletion and status changes.
  perform pg_advisory_xact_lock(hashtextextended('application-draft:' || actor::text, 0));
  select c.id into selected_cycle from rush.rush_cycles c
  where c.status = 'OPEN' and (c.opens_at is null or c.opens_at <= now())
    and (c.closes_at is null or c.closes_at >= now())
  order by c.created_at desc limit 1;
  if selected_cycle is distinct from cycle_id or not rush.application_portal_allows(actor) then
    raise exception 'application can no longer be edited' using errcode = '55000';
  end if;
  select a.* into existing from rush.applications a
  join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = actor and a.cycle_id = selected_cycle
  for update of a;
  if found then
    if existing.status not in ('DRAFT', 'NEEDS_INFO') then
      raise exception 'application can no longer be edited' using errcode = '55000';
    end if;
    if existing.draft_mutation_id = mutation_id then
      if existing.draft_mutation_expected is not distinct from expected_revision
        and existing.draft_mutation_payload = payload then
        return jsonb_build_object('kind', 'saved', 'revision', existing.draft_revision);
      end if;
      raise exception 'mutation id reused with different draft' using errcode = '22023';
    end if;
    if existing.draft_revision is distinct from expected_revision then
      return jsonb_build_object('kind', 'conflict', 'draft', rush.application_draft());
    end if;
  elsif expected_revision is not null then
    return jsonb_build_object('kind', 'conflict', 'draft', null);
  end if;
  saved_id := rush.save_application_draft_unchecked(payload);
  if not exists (select 1 from rush.applications a where a.id = saved_id and a.cycle_id = selected_cycle) then
    raise exception 'application cycle changed' using errcode = '55000';
  end if;
  update rush.applications a set
    draft_revision = gen_random_uuid(),
    draft_mutation_id = mutation_id,
    draft_mutation_expected = expected_revision,
    draft_mutation_payload = payload
  where a.id = saved_id returning a.* into existing;
  return jsonb_build_object('kind', 'saved', 'revision', existing.draft_revision);
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."save_application_draft_v2"(jsonb, uuid, uuid, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_application_draft_v2"(jsonb, uuid, uuid, text) FROM PUBLIC;
