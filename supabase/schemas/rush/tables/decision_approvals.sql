CREATE TABLE "rush"."decision_approvals" (
  "id"          text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "decision_id" text                     NOT NULL,
  "approver_id" uuid                     NOT NULL,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "decision_approvals_decision_id_approver_id_key" UNIQUE (decision_id, approver_id),
  CONSTRAINT "decision_approvals_pkey" PRIMARY KEY (id),
  CONSTRAINT "decision_approvals_decision_id_fkey" FOREIGN KEY (decision_id) REFERENCES rush.decisions(id) ON DELETE CASCADE,
  CONSTRAINT "decision_approvals_approver_id_fkey" FOREIGN KEY (approver_id) REFERENCES rush.profiles(id)
);

ALTER TABLE "rush"."decision_approvals"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."decision_approvals"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "approvals_read_panel" ON "rush"."decision_approvals"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.decisions d
  WHERE
    ((d.id = decision_approvals.decision_id) AND (d.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['PANEL'::rush.member_role, 'OWNER'::rush.member_role]) AS
    actor_cycles_with_role))))));

GRANT SELECT ON TABLE "rush"."decision_approvals" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."decision_approvals" TO "postgres", "service_role";
