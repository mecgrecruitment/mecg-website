CREATE TYPE "public"."decision_value" AS ENUM (
  'accepted',
  'rejected',
  'waitlisted'
);

GRANT USAGE ON TYPE "public"."decision_value" TO "postgres";
