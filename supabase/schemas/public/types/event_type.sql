CREATE TYPE "public"."event_type" AS ENUM (
  'open_rush',
  'invite_only',
  'internal'
);

GRANT USAGE ON TYPE "public"."event_type" TO "postgres";
