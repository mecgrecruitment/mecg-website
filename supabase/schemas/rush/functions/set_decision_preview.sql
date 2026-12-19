CREATE OR REPLACE FUNCTION rush.set_decision_preview(target_decision_id text, preview_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
declare d rush.decisions%rowtype;
begin
  select * into d from rush.decisions where id = target_decision_id;
  if d.id is null or not rush.has_cycle_role(d.cycle_id, array['PANEL','OWNER']::rush.member_role[])
     or not rush.has_cycle_capability(d.cycle_id, 'CANDIDATE_ACCESS') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if rush.actor_has_application_conflict(d.application_id) then
    raise exception 'conflict declared' using errcode = '42501';
  end if;

  if preview_text is null then
    delete from rush.decision_correspondence where decision_id = d.id;
    return;
  end if;

  insert into rush.decision_correspondence (decision_id, preview)
  values (d.id, trim(preview_text))
  on conflict (decision_id) do update set preview = excluded.preview;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."set_decision_preview"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."set_decision_preview"(text, text) FROM PUBLIC;
