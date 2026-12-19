CREATE TYPE "rush"."member_role" AS ENUM (
  'MEMBER',
  'BOARD',
  'PANEL',
  'OWNER',
  'RECRUITMENT_COMMITTEE'
);

GRANT USAGE ON TYPE "rush"."member_role" TO "authenticated", "postgres", "service_role";
