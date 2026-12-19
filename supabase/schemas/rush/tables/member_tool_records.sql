CREATE TABLE "rush"."member_tool_records" (
  "id"         uuid                     NOT NULL,
  "cycle_id"   text                     NOT NULL,
  "kind"       text                     NOT NULL,
  "owner_id"   uuid                     NOT NULL,
  "content"    jsonb                    NOT NULL,
  "review"     jsonb                    NOT NULL DEFAULT '{"note": "", "scope": "", "source": "", "sharing": "Restricted", "reviewerId": null, "verification": "Pending"}'::jsonb,
  "revision"   integer                  NOT NULL DEFAULT 1,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "member_tool_records_kind_check" CHECK ((kind = ANY (ARRAY['pipeline'::text, 'evidence'::text, 'lab'::text]))),
  CONSTRAINT "member_tool_records_pkey" PRIMARY KEY (id),
  CONSTRAINT "member_tool_records_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES rush.profiles(id),
  CONSTRAINT "member_tool_records_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."member_tool_records"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX member_tool_records_scope ON rush.member_tool_records USING btree (cycle_id, kind, updated_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."member_tool_records" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.member_tool_records FROM authenticated;
