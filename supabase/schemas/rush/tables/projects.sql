CREATE TABLE "rush"."projects" (
  "id"           text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "slug"         text                     NOT NULL,
  "title"        text                     NOT NULL,
  "client_label" text                     NOT NULL DEFAULT ''::text,
  "industry"     text                     NOT NULL DEFAULT ''::text,
  "semester"     text                     NOT NULL DEFAULT ''::text,
  "decision"     text                     NOT NULL DEFAULT ''::text,
  "context"      text                     NOT NULL DEFAULT ''::text,
  "handoff"      text                     NOT NULL DEFAULT ''::text,
  "methods"      jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "deliverables" jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "constraints"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "member_work"  jsonb                    NOT NULL DEFAULT '[]'::jsonb,
  "is_public"    boolean                  NOT NULL DEFAULT false,
  "sort_order"   integer                  NOT NULL DEFAULT 0,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "projects_client_label_check" CHECK ((char_length(client_label) <= 200)),
  CONSTRAINT "projects_context_check" CHECK ((char_length(context) <= 4000)),
  CONSTRAINT "projects_decision_check" CHECK ((char_length(decision) <= 400)),
  CONSTRAINT "projects_handoff_check" CHECK ((char_length(handoff) <= 2000)),
  CONSTRAINT "projects_industry_check" CHECK ((char_length(industry) <= 120)),
  CONSTRAINT "projects_pkey" PRIMARY KEY (id),
  CONSTRAINT "projects_semester_check" CHECK ((char_length(semester) <= 60)),
  CONSTRAINT "projects_slug_check" CHECK (((slug ~ '^[a-z0-9][a-z0-9-]*$'::text) AND (char_length(slug) <= 80))),
  CONSTRAINT "projects_slug_key" UNIQUE (slug),
  CONSTRAINT "projects_title_check" CHECK (((char_length(TRIM(BOTH FROM title)) >= 1) AND (char_length(TRIM(BOTH FROM title)) <= 200)))
);

ALTER TABLE "rush"."projects"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."projects"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX projects_public_sort_idx ON rush.projects USING btree (is_public, sort_order);

CREATE POLICY "projects_read_internal" ON "rush"."projects"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM (rush.memberships m
     JOIN rush.profiles p ON ((p.id = m.user_id)))
  WHERE ((m.user_id = rush.actor_id()) AND m.active AND p.active))));

GRANT SELECT ON TABLE "rush"."projects" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."projects" TO "postgres", "service_role";
