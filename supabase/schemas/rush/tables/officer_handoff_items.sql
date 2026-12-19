CREATE TABLE "rush"."officer_handoff_items" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "handoff_id" uuid                     NOT NULL,
  "position"   integer                  NOT NULL,
  "kind"       text                     NOT NULL,
  "label"      text                     NOT NULL,
  "detail"     text                     NOT NULL DEFAULT ''::text,
  "done_at"    timestamp with time zone,
  "done_by"    uuid,
  CONSTRAINT "officer_handoff_items_detail_check" CHECK (((char_length(detail) <= 1000) AND (detail = btrim(detail)))),
  CONSTRAINT "officer_handoff_items_handoff_id_position_key" UNIQUE (handoff_id, "position") DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT "officer_handoff_items_kind_check" CHECK ((kind = ANY (ARRAY['ACCOUNT'::text, 'ACCESS'::text, 'OPEN_ITEM'::text]))),
  CONSTRAINT "officer_handoff_items_label_check" CHECK ((((char_length(label) >= 1) AND (char_length(label) <= 200)) AND (label = btrim(label)))),
  CONSTRAINT "officer_handoff_items_pkey" PRIMARY KEY (id),
  CONSTRAINT "officer_handoff_items_position_check" CHECK ((("position" >= 1) AND ("position" <= 40))),
  CONSTRAINT "officer_handoff_items_handoff_id_fkey" FOREIGN KEY (handoff_id) REFERENCES rush.officer_handoffs(id) ON DELETE CASCADE,
  CONSTRAINT "officer_handoff_items_done_by_fkey" FOREIGN KEY (done_by) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."officer_handoff_items"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."officer_handoff_items"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX officer_handoff_items_handoff ON rush.officer_handoff_items USING btree (handoff_id, "position");

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."officer_handoff_items" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.officer_handoff_items FROM authenticated;
