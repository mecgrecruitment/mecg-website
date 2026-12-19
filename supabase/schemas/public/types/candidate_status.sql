CREATE TYPE "public"."candidate_status" AS ENUM (
  'active',
  'advanced',
  'cut',
  'waitlisted',
  'withdrawn',
  'accepted',
  'rejected'
);

GRANT USAGE ON TYPE "public"."candidate_status" TO "postgres";
