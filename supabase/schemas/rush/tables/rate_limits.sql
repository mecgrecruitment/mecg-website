CREATE TABLE "rush"."rate_limits" (
  "bucket"       text                     NOT NULL,
  "count"        integer                  NOT NULL DEFAULT 1,
  "window_start" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "rate_limits_pkey" PRIMARY KEY (bucket)
);

ALTER TABLE "rush"."rate_limits"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."rate_limits"
  FORCE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE "rush"."rate_limits" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."rate_limits" TO "postgres", "service_role";
