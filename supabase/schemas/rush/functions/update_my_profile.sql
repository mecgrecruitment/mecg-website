CREATE OR REPLACE FUNCTION rush.update_my_profile (
  display_name   text,
  grad_term      text,
  major          text,
  position_title text,
  bio            text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
-- The parameters are deliberately named after the columns they set, which makes
-- the RPC contract read well from TypeScript but makes every reference on the
-- right-hand side of the UPDATE ambiguous. Same directive submit_application
-- already uses: an ambiguous name resolves to the parameter.
#variable_conflict use_variable
declare
  actor uuid := rush.actor_id();
  clean_name text := trim(coalesce(display_name, ''));
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  if char_length(clean_name) not between 1 and 120 then
    raise exception 'invalid display name' using errcode = '22023';
  end if;
  if grad_term is not null and char_length(trim(grad_term)) > 40 then raise exception 'invalid graduation term' using errcode = '22023'; end if;
  if major is not null and char_length(trim(major)) > 120 then raise exception 'invalid major' using errcode = '22023'; end if;
  if position_title is not null and char_length(trim(position_title)) > 120 then raise exception 'invalid position' using errcode = '22023'; end if;
  if bio is not null and char_length(bio) > 1000 then raise exception 'invalid bio' using errcode = '22023'; end if;

  update rush.profiles p set
    display_name = clean_name,
    grad_term = nullif(trim(coalesce(grad_term, '')), ''),
    major = nullif(trim(coalesce(major, '')), ''),
    position_title = nullif(trim(coalesce(position_title, '')), ''),
    bio = nullif(trim(coalesce(bio, '')), ''),
    updated_at = now()
  where p.id = actor;
  if not found then raise exception 'profile missing' using errcode = 'P0002'; end if;
  return true;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."update_my_profile"(text, text, text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."update_my_profile"(text, text, text, text, text) FROM PUBLIC;
