CREATE TABLE "rush"."project_delivery" (
  "project_id"        text                     NOT NULL,
  "status"            text                     NOT NULL DEFAULT 'SCOPING'::text,
  "lead_id"           uuid,
  "health"            text,
  "health_note"       text                     NOT NULL DEFAULT ''::text,
  "health_set_at"     timestamp with time zone,
  "health_set_by"     uuid,
  "closed_at"         timestamp with time zone,
  "last_contact_on"   date,
  "last_contact_note" text                     NOT NULL DEFAULT ''::text,
  "milestones"        jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "risks"             jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "revision"          integer                  NOT NULL DEFAULT 0,
  "updated_at"        timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"        uuid,
  CONSTRAINT "project_delivery_health_check" CHECK ((health = ANY (ARRAY['ON_TRACK'::text, 'AT_RISK'::text, 'OFF_TRACK'::text]))),
  CONSTRAINT "project_delivery_health_note_check" CHECK ((char_length(health_note) <= 1000)),
  CONSTRAINT "project_delivery_health_set_by_fkey" FOREIGN KEY (health_set_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "project_delivery_last_contact_note_check" CHECK ((char_length(last_contact_note) <= 1000)),
  CONSTRAINT "project_delivery_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "project_delivery_pkey" PRIMARY KEY (project_id),
  CONSTRAINT "project_delivery_revision_check" CHECK ((revision >= 0)),
  CONSTRAINT "project_delivery_status_check" CHECK ((status = ANY (ARRAY['SCOPING'::text, 'ACTIVE'::text, 'FINAL'::text, 'CLOSED'::text]))),
  CONSTRAINT "project_delivery_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "project_delivery_project_id_fkey" FOREIGN KEY (project_id) REFERENCES rush.projects(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."project_delivery"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."project_delivery"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX project_delivery_lead ON rush.project_delivery USING btree (lead_id)
  WHERE (lead_id IS NOT NULL);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."project_delivery" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.project_delivery FROM authenticated;
