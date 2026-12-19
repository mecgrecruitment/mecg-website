CREATE OR REPLACE FUNCTION rush.validate_engagement_date (
  v text
)
  RETURNS date
  LANGUAGE plpgsql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
begin
 if v is null or v='' then return null; end if;
 if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid date' using errcode='22023'; end if;
 begin return v::date; exception when others then raise exception 'Invalid date' using errcode='22023'; end;
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."validate_engagement_date"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."validate_engagement_date"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.validate_engagement_date(text) FROM authenticated;
