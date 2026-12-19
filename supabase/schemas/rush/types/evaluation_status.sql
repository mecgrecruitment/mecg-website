CREATE TYPE "rush"."evaluation_status" AS ENUM (
  'DRAFT',
  'SUBMITTED',
  'LOCKED',
  'SUPERSEDED',
  'VOID'
);

GRANT USAGE ON TYPE "rush"."evaluation_status" TO "authenticated", "postgres", "service_role";
