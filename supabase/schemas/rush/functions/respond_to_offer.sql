CREATE OR REPLACE FUNCTION rush.respond_to_offer (
  target_application_id text,
  accept                boolean
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_detail text;
begin
  if rush.actor_id() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if accept is null then raise exception 'response required' using errcode = '22023'; end if;
  begin
    perform rush.offer_apply_respond(null, null, target_application_id, accept, false, null);
  exception
    when sqlstate 'P0002' then
      -- Keep the old split: a missing application is "no offer", someone else's is forbidden.
      if exists (select 1 from rush.applications where id = target_application_id) then
        raise exception 'forbidden' using errcode = '42501';
      end if;
      raise;
    when sqlstate 'P0001' then
      get stacked diagnostics v_detail = pg_exception_detail;
      perform rush.decision_legacy_raise(v_detail, 'offer');
  end;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."respond_to_offer"(text, boolean) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."respond_to_offer"(text, boolean) FROM PUBLIC;
