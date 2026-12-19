CREATE TYPE "rush"."event_status" AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'CLOSED',
  'CANCELLED'
);

GRANT USAGE ON TYPE "rush"."event_status" TO "authenticated", "postgres", "service_role";
