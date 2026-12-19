CREATE TYPE "public"."candidate_stage" AS ENUM (
  'applied',
  'speed_dating',
  'group_case',
  'interview',
  'hash',
  'decided'
);

GRANT USAGE ON TYPE "public"."candidate_stage" TO "postgres";
