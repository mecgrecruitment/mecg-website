CREATE TYPE "rush"."decision_outcome" AS ENUM (
  'OFFER',
  'WAITLIST',
  'REJECT',
  'PROCEDURAL_REVIEW'
);

GRANT USAGE ON TYPE "rush"."decision_outcome" TO "authenticated", "postgres", "service_role";
