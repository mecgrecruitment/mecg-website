CREATE TYPE "public"."vote_value" AS ENUM (
  'advance',
  'cut',
  'discuss'
);

GRANT USAGE ON TYPE "public"."vote_value" TO "postgres";
