CREATE TYPE "rush"."assignment_status" AS ENUM (
  'ASSIGNED',
  'IN_PROGRESS',
  'SUBMITTED',
  'LOCKED',
  'RECUSED',
  'MISSED'
);

GRANT USAGE ON TYPE "rush"."assignment_status" TO "authenticated", "postgres", "service_role";
