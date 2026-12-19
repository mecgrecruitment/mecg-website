CREATE TYPE "public"."hash_visibility" AS ENUM (
  'anonymous',
  'open'
);

GRANT USAGE ON TYPE "public"."hash_visibility" TO "postgres";
