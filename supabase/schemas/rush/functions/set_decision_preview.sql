CREATE OR REPLACE FUNCTION rush.set_decision_preview (
  target_decision_id text,
  preview_text       text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare d rush.decisions%rowtype;
begin
  select * into d from rush.decisions where id=target_decision_id;
  if d.id is null or not rush.has_cycle_role(d.cycle_id, array['PANEL','OWNER']::rush.member_role[]) then raise exception 'forbidden' using errcode='42501'; end if;
  if exists(select 1 from rush.conflict_declarations where application_id=d.application_id and declarer_id=rush.actor_id()) then raise exception 'conflict declared' using errcode='42501'; end if;
  update rush.decisions set communication_preview = trim(preview_text) where id=target_decision_id;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."set_decision_preview"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_decision_preview"(text, text) FROM PUBLIC;
