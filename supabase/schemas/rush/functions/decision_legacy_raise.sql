CREATE OR REPLACE FUNCTION rush.decision_legacy_raise (
  p_detail  text,
  p_context text DEFAULT ''::text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare
  v_code text;
begin
  begin
    v_code := (p_detail::jsonb) ->> 'code';
  exception when others then
    v_code := null;
  end;
  case v_code
    when 'ACTOR_CONFLICT' then raise exception 'conflict declared' using errcode = '42501';
    when 'RELEASE_FORBIDDEN' then raise exception 'panel role required' using errcode = '42501';
    when 'DECISION_MISSING' then raise exception 'decision missing' using errcode = 'P0002';
    when 'NO_OFFER' then raise exception 'no released offer' using errcode = '42501';
    when 'CYCLE_NOT_IN_DECISION_LOCK' then
      raise exception '%', case p_context when 'approve' then 'cycle closed' else 'cycle not in decision lock' end using errcode = '55000';
    when 'APPLICATION_WITHDRAWN' then raise exception 'application withdrawn' using errcode = '55000';
    when 'EVIDENCE_NOT_READY' then
      raise exception 'complete and freeze two evaluations in every weighted round before deciding' using errcode = '55000';
    when 'DECISION_NOT_LOCKED', 'APPROVALS_REQUIRED' then raise exception 'decision not locked' using errcode = '55000';
    when 'DECISION_CLOSED' then raise exception 'decision closed' using errcode = '55000';
    when 'OFFER_EXPIRED' then raise exception 'offer expired' using errcode = '55000';
    when 'OFFER_ALREADY_ANSWERED' then raise exception 'offer already answered' using errcode = '55000';
    else raise exception 'decision rule violated' using errcode = '55000';
  end case;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."decision_legacy_raise"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."decision_legacy_raise"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.decision_legacy_raise(text, text) FROM authenticated;
