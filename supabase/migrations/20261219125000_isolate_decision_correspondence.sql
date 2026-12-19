-- Keep applicant email previews outside decision rows used for blind review.
CREATE TABLE rush.decision_correspondence (
  decision_id text primary key references rush.decisions(id) on delete cascade,
  preview text not null check (char_length(trim(preview)) between 1 and 4000)
);

ALTER TABLE rush.decision_correspondence ENABLE ROW LEVEL SECURITY;
ALTER TABLE rush.decision_correspondence FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE rush.decision_correspondence FROM public, anon, authenticated;
GRANT SELECT ON TABLE rush.decision_correspondence TO authenticated;
GRANT ALL ON TABLE rush.decision_correspondence TO service_role;

CREATE POLICY decision_correspondence_read_authorized ON rush.decision_correspondence
  FOR SELECT TO authenticated USING (
    exists (
      select 1 from rush.decisions decision
      where decision.id = decision_correspondence.decision_id
        and decision.cycle_id in (select rush.actor_cycles_with_role(array['PANEL','OWNER']::rush.member_role[]))
        and decision.cycle_id in (select rush.actor_cycles_with_capability('CANDIDATE_ACCESS'))
        and not coalesce(decision.application_id in (select rush.actor_conflicted_application_ids()), false)
    )
  );

INSERT INTO rush.decision_correspondence (decision_id, preview)
SELECT id, communication_preview
FROM rush.decisions
WHERE communication_preview IS NOT NULL;

UPDATE rush.decisions SET communication_preview = NULL WHERE communication_preview IS NOT NULL;
ALTER TABLE rush.decisions DROP CONSTRAINT decisions_communication_preview_check;
ALTER TABLE rush.decisions ADD CONSTRAINT decisions_communication_preview_check CHECK (communication_preview IS NULL);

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
