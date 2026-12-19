CREATE TYPE "rush"."application_status" AS ENUM (
  'DRAFT',
  'SUBMITTED',
  'NEEDS_INFO',
  'ELIGIBLE',
  'INVITED',
  'GROUP_CASE',
  'IN_PROCESS',
  'FINAL_REVIEW',
  'OFFERED',
  'WAITLISTED',
  'REJECTED',
  'WITHDRAWN'
);

GRANT USAGE ON TYPE "rush"."application_status" TO "authenticated", "postgres", "service_role";
