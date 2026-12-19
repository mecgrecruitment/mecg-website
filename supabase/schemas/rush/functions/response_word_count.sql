CREATE OR REPLACE FUNCTION rush.response_word_count (
  value text
)
  RETURNS integer
  LANGUAGE sql
  IMMUTABLE
  SET search_path TO ''
  AS $function$
  select case
    when value is null or pg_catalog.regexp_replace(value, E'^\\s+|\\s+$', '', 'g') = '' then 0
    else pg_catalog.array_length(
      pg_catalog.regexp_split_to_array(
        pg_catalog.regexp_replace(value, E'^\\s+|\\s+$', '', 'g'),
        E'\\s+'
      ),
      1
    )
  end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."response_word_count"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."response_word_count"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.response_word_count(text) FROM authenticated;
