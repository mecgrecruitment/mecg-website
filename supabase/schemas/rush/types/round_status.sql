CREATE TYPE "rush"."round_status" AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'ACTIVE',
  'FROZEN',
  'FINALIZED',
  'ARCHIVED'
);

GRANT USAGE ON TYPE "rush"."round_status" TO "authenticated", "postgres", "service_role";
