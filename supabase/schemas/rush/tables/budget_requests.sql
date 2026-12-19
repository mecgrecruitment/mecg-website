CREATE TABLE "rush"."budget_requests" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "requester_id"     uuid,
  "kind"             text                     NOT NULL,
  "title"            text                     NOT NULL,
  "category"         text                     NOT NULL,
  "amount_cents"     integer                  NOT NULL,
  "spent_on"         date,
  "receipt_url"      text                     NOT NULL DEFAULT ''::text,
  "notes"            text                     NOT NULL DEFAULT ''::text,
  "status"           text                     NOT NULL DEFAULT 'SUBMITTED'::text,
  "decision_note"    text                     NOT NULL DEFAULT ''::text,
  "decided_at"       timestamp with time zone,
  "decided_by"       uuid,
  "paid_on"          date,
  "payment_note"     text                     NOT NULL DEFAULT ''::text,
  "paid_recorded_at" timestamp with time zone,
  "paid_recorded_by" uuid,
  "revision"         integer                  NOT NULL DEFAULT 1,
  "created_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "updated_by"       uuid,
  CONSTRAINT "budget_requests_amount_cents_check" CHECK (((amount_cents >= 1) AND (amount_cents <= 1000000))),
  CONSTRAINT "budget_requests_category_check"
    CHECK ((category = ANY (ARRAY['EVENTS'::text, 'RECRUITMENT'::text, 'CLIENT_WORK'::text, 'MARKETING'::text, 'OPERATIONS'::text, 'OTHER'::text]))),
  CONSTRAINT "budget_requests_check1" CHECK (
CASE status
    WHEN 'SUBMITTED'::text THEN (decided_at IS NULL)
    WHEN 'WITHDRAWN'::text THEN true
    ELSE (decided_at IS NOT NULL)
END),
  CONSTRAINT "budget_requests_check2" CHECK (((status = 'PAID'::text) = ((paid_on IS NOT NULL) AND (paid_recorded_at IS NOT NULL)))),
  CONSTRAINT "budget_requests_check3" CHECK (((status <> 'DENIED'::text) OR (decision_note <> ''::text))),
  CONSTRAINT "budget_requests_check" CHECK (((kind <> 'REIMBURSEMENT'::text) OR (spent_on IS NOT NULL))),
  CONSTRAINT "budget_requests_decision_note_check" CHECK (((char_length(decision_note) <= 1000) AND (decision_note !~ '^\s|\s$'::text))),
  CONSTRAINT "budget_requests_kind_check" CHECK ((kind = ANY (ARRAY['REIMBURSEMENT'::text, 'PURCHASE'::text]))),
  CONSTRAINT "budget_requests_notes_check" CHECK (((char_length(notes) <= 2000) AND (notes !~ '^\s|\s$'::text))),
  CONSTRAINT "budget_requests_payment_note_check" CHECK (((char_length(payment_note) <= 200) AND (payment_note !~ '^\s|\s$'::text))),
  CONSTRAINT "budget_requests_pkey" PRIMARY KEY (id),
  CONSTRAINT "budget_requests_receipt_url_check" CHECK (((receipt_url = ''::text) OR ((char_length(receipt_url) <= 500) AND (receipt_url ~ '^https://[^[:space:]]+$'::text)))),
  CONSTRAINT "budget_requests_revision_check" CHECK ((revision >= 1)),
  CONSTRAINT "budget_requests_status_check" CHECK ((status = ANY (ARRAY['SUBMITTED'::text, 'APPROVED'::text, 'DENIED'::text, 'PAID'::text, 'WITHDRAWN'::text]))),
  CONSTRAINT "budget_requests_title_check" CHECK ((((char_length(title) >= 1) AND (char_length(title) <= 200)) AND (title !~ '^\s|\s$'::text))),
  CONSTRAINT "budget_requests_decided_by_fkey" FOREIGN KEY (decided_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "budget_requests_paid_recorded_by_fkey" FOREIGN KEY (paid_recorded_by) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "budget_requests_requester_id_fkey" FOREIGN KEY (requester_id) REFERENCES rush.profiles(id) ON DELETE SET NULL,
  CONSTRAINT "budget_requests_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES rush.profiles(id) ON DELETE SET NULL
);

ALTER TABLE "rush"."budget_requests"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."budget_requests"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX budget_requests_created ON rush.budget_requests USING btree (created_at DESC);

CREATE INDEX budget_requests_requester ON rush.budget_requests USING btree (requester_id, created_at DESC);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."budget_requests" TO "postgres", "service_role";

REVOKE ALL ON TABLE "rush"."budget_requests" FROM "authenticated";
