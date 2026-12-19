CREATE TABLE "rush"."officer_handoffs" (
  "id"           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "role_title"   text                     NOT NULL,
  "outgoing_id"  uuid                     NOT NULL,
  "incoming_id"  uuid,
  "due_on"       date,
  "status"       text                     NOT NULL DEFAULT 'OPEN'::text,
  "notes"        text                     NOT NULL DEFAULT ''::text,
  "revision"     integer                  NOT NULL DEFAULT 1,
  "completed_at" timestamp with time zone,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "created_by"   uuid,
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"   uuid,
  CONSTRAINT "officer_handoffs_check1" CHECK (((status = 'COMPLETE'::text) = (completed_at IS NOT NULL))),
  CONSTRAINT "officer_handoffs_check2" CHECK (((status <> 'COMPLETE'::text) OR (incoming_id IS NOT NULL))),
  CONSTRAINT "officer_handoffs_check" CHECK (((incoming_id IS NULL) OR (incoming_id <> outgoing_id))),
  CONSTRAINT "officer_handoffs_notes_check" CHECK (((char_length(notes) <= 2000) AND (notes = btrim(notes)))),
  CONSTRAINT "officer_handoffs_pkey" PRIMARY KEY (id),
  CONSTRAINT "officer_handoffs_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "officer_handoffs_role_title_check" CHECK ((((char_length(role_title) >= 1) AND (char_length(role_title) <= 80)) AND (role_title = btrim(role_title)))),
  CONSTRAINT "officer_handoffs_status_check" CHECK ((status = ANY (ARRAY['OPEN'::text, 'COMPLETE'::text, 'CANCELLED'::text]))),
  CONSTRAINT "officer_handoffs_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "officer_handoffs_incoming_id_fkey" FOREIGN KEY (incoming_id) REFERENCES rush.profiles(id),
  CONSTRAINT "officer_handoffs_outgoing_id_fkey" FOREIGN KEY (outgoing_id) REFERENCES rush.profiles(id),
  CONSTRAINT "officer_handoffs_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."officer_handoffs"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."officer_handoffs"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX officer_handoffs_status ON rush.officer_handoffs USING btree (status, due_on, created_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."officer_handoffs" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.officer_handoffs FROM authenticated;
