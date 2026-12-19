CREATE TYPE "public"."membership_request_status" AS ENUM (
  'pending',
  'approved',
  'denied'
);

GRANT USAGE ON TYPE "public"."membership_request_status" TO "postgres";
