CREATE TYPE "public"."member_role" AS ENUM (
  'board',
  'recruitment_committee',
  'general_member'
);

GRANT USAGE ON TYPE "public"."member_role" TO "postgres";
