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
