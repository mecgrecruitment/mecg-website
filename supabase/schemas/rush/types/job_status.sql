CREATE TYPE "rush"."job_status" AS ENUM (
  'QUEUED',
  'RUNNING',
  'DONE',
  'DEAD'
);

GRANT USAGE ON TYPE "rush"."job_status" TO "authenticated", "postgres", "service_role";
