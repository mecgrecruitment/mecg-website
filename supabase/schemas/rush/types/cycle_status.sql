CREATE TYPE "rush"."cycle_status" AS ENUM (
  'DRAFT',
  'OPEN',
  'IN_PROCESS',
  'DECISION_LOCK',
  'CLOSED',
  'ARCHIVED'
);

GRANT USAGE ON TYPE "rush"."cycle_status" TO "authenticated", "postgres", "service_role";
