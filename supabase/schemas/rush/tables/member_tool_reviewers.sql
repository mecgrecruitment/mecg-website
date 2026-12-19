CREATE TABLE "rush"."member_tool_reviewers" (
  "cycle_id" text NOT NULL,
  "kind"     text NOT NULL,
  "user_id"  uuid NOT NULL,
  CONSTRAINT "member_tool_reviewers_kind_check" CHECK ((kind = ANY (ARRAY['pipeline'::text, 'evidence'::text, 'lab'::text]))),
  CONSTRAINT "member_tool_reviewers_pkey" PRIMARY KEY (cycle_id, kind, user_id),
  CONSTRAINT "member_tool_reviewers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES rush.profiles(id) ON DELETE CASCADE,
  CONSTRAINT "member_tool_reviewers_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."member_tool_reviewers"
  ENABLE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."member_tool_reviewers" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.member_tool_reviewers FROM authenticated;
