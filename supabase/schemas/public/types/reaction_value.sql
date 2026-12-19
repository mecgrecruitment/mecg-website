CREATE TYPE "public"."reaction_value" AS ENUM (
  'strong_yes',
  'yes',
  'no',
  'strong_no'
);

GRANT USAGE ON TYPE "public"."reaction_value" TO "postgres";
