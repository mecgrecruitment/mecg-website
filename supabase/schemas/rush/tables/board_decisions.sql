CREATE TABLE "rush"."board_decisions" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "decided_on"    date                     NOT NULL,
  "title"         text                     NOT NULL,
  "category"      text                     NOT NULL,
  "outcome"       text                     NOT NULL,
  "summary"       text                     NOT NULL DEFAULT ''::text,
  "votes_for"     integer,
  "votes_against" integer,
  "votes_abstain" integer,
  "minutes_url"   text                     NOT NULL DEFAULT ''::text,
  "revision"      integer                  NOT NULL DEFAULT 1,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "created_by"    uuid,
  "updated_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"    uuid,
  CONSTRAINT "board_decisions_category_check"
    CHECK ((category = ANY (ARRAY['MEMBERSHIP'::text, 'RECRUITMENT'::text, 'FINANCE'::text, 'CLIENTS'::text, 'OPERATIONS'::text, 'POLICY'::text, 'OTHER'::text]))),
  CONSTRAINT "board_decisions_check" CHECK ((((votes_for IS NULL) AND (votes_against IS NULL) AND (votes_abstain IS NULL)) OR ((votes_for IS NOT NULL) AND (votes_against IS
    NOT NULL) AND (votes_abstain IS NOT NULL)))),
  CONSTRAINT "board_decisions_minutes_url_check" CHECK (((minutes_url = ''::text) OR ((char_length(minutes_url) <= 500) AND (minutes_url ~ '^https://[^[:space:]]+$'::text)))),
  CONSTRAINT "board_decisions_outcome_check" CHECK ((outcome = ANY (ARRAY['APPROVED'::text, 'REJECTED'::text, 'DEFERRED'::text, 'NOTED'::text, 'WITHDRAWN'::text]))),
  CONSTRAINT "board_decisions_pkey" PRIMARY KEY (id),
  CONSTRAINT "board_decisions_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "board_decisions_summary_check" CHECK (((char_length(summary) <= 2000) AND (summary = btrim(summary)))),
  CONSTRAINT "board_decisions_title_check" CHECK ((((char_length(title) >= 1) AND (char_length(title) <= 200)) AND (title = btrim(title)))),
  CONSTRAINT "board_decisions_votes_abstain_check" CHECK (((votes_abstain >= 0) AND (votes_abstain <= 200))),
  CONSTRAINT "board_decisions_votes_against_check" CHECK (((votes_against >= 0) AND (votes_against <= 200))),
  CONSTRAINT "board_decisions_votes_for_check" CHECK (((votes_for >= 0) AND (votes_for <= 200))),
  CONSTRAINT "board_decisions_created_by_fkey" FOREIGN KEY (created_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "board_decisions_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."board_decisions"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."board_decisions"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX board_decisions_decided_on ON rush.board_decisions USING btree (decided_on DESC, created_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."board_decisions" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.board_decisions FROM authenticated;
