CREATE OR REPLACE FUNCTION rush.end_hash_ballot_openings()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  prior_stage text := case when old.status = 'DECISION_LOCK' then 'FINAL'
                           when old.status in ('OPEN', 'IN_PROCESS') then old.hash_stage end;
  next_stage text := case when new.status = 'DECISION_LOCK' then 'FINAL'
                          when new.status in ('OPEN', 'IN_PROCESS') then new.hash_stage end;
begin
  if prior_stage is distinct from next_stage then
    new.hash_presenting_application_id := null;
    delete from rush.hash_pending_presenters where cycle_id = old.id;
    delete from rush.hash_ballot_openings o using rush.applications a
    where a.id = o.application_id and a.cycle_id = old.id and o.stage = prior_stage
      and not exists (
        select 1 from rush.hash_ballot_seals s where s.application_id = o.application_id and s.stage = o.stage
      );
  end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."end_hash_ballot_openings"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."end_hash_ballot_openings"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.end_hash_ballot_openings() FROM authenticated;

REVOKE ALL ON FUNCTION rush.end_hash_ballot_openings() FROM service_role;
