CREATE TABLE "rush"."client_feedback" (
  "project_id"         text                     NOT NULL,
  "cycle_id"           text                     NOT NULL,
  "lead_id"            uuid                     NOT NULL,
  "token_digest"       text,
  "expires_at"         timestamp with time zone,
  "requested_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "requested_by"       uuid,
  "submitted_at"       timestamp with time zone,
  "satisfaction"       smallint,
  "would_rehire"       text,
  "quote"              text                     NOT NULL DEFAULT ''::text,
  "attribution"        text                     NOT NULL DEFAULT ''::text,
  "quote_permission"   boolean,
  "logo_permission"    boolean,
  "permission_scope"   text                     NOT NULL DEFAULT ''::text,
  "evidence_record_id" uuid,
  CONSTRAINT "client_feedback_attribution_check" CHECK ((char_length(attribution) <= 200)),
  CONSTRAINT "client_feedback_check1" CHECK (((submitted_at IS NULL) OR (token_digest IS NULL))),
  CONSTRAINT "client_feedback_check" CHECK (((submitted_at IS NULL) = (satisfaction IS NULL))),
  CONSTRAINT "client_feedback_permission_scope_check" CHECK ((char_length(permission_scope) <= 1000)),
  CONSTRAINT "client_feedback_pkey" PRIMARY KEY (project_id),
  CONSTRAINT "client_feedback_quote_check" CHECK ((char_length(quote) <= 1000)),
  CONSTRAINT "client_feedback_satisfaction_check" CHECK (((satisfaction >= 1) AND (satisfaction <= 5))),
  CONSTRAINT "client_feedback_token_digest_check" CHECK ((token_digest ~ '^[0-9a-f]{64}$'::text)),
  CONSTRAINT "client_feedback_token_digest_key" UNIQUE (token_digest),
  CONSTRAINT "client_feedback_would_rehire_check" CHECK ((would_rehire = ANY (ARRAY['YES'::text, 'MAYBE'::text, 'NO'::text]))),
  CONSTRAINT "client_feedback_evidence_record_id_fkey" FOREIGN KEY (evidence_record_id) REFERENCES rush.member_tool_records(id) ON DELETE SET NULL,
  CONSTRAINT "client_feedback_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES rush.profiles(id),
  CONSTRAINT "client_feedback_requested_by_fkey" FOREIGN KEY (requested_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "client_feedback_project_id_fkey" FOREIGN KEY (project_id) REFERENCES rush.projects(id) ON DELETE CASCADE,
  CONSTRAINT "client_feedback_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id) ON DELETE CASCADE
);

ALTER TABLE "rush"."client_feedback"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."client_feedback"
  FORCE ROW LEVEL SECURITY;

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."client_feedback" TO "postgres", "service_role";

REVOKE ALL ON TABLE rush.client_feedback FROM authenticated;
