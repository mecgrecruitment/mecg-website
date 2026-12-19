CREATE TYPE "rush"."decision_status" AS ENUM (
  'PENDING',
  'APPROVED',
  'LOCKED',
  'RELEASED',
  'SUPERSEDED'
);

GRANT USAGE ON TYPE "rush"."decision_status" TO "authenticated", "postgres", "service_role";
