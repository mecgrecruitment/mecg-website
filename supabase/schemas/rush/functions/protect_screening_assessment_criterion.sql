CREATE OR REPLACE FUNCTION rush.protect_screening_assessment_criterion()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  if tg_op = 'UPDATE' and new.id = old.id then return new; end if;
  if exists (
    select 1 from rush.assessments where source = 'screening_review'
      and ratings @> jsonb_build_array(jsonb_build_object('criterionId', old.id))
  ) then
    raise exception 'criterion is referenced by a screening rating' using errcode = '23503';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."protect_screening_assessment_criterion"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."protect_screening_assessment_criterion"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.protect_screening_assessment_criterion() FROM authenticated;

REVOKE ALL ON FUNCTION rush.protect_screening_assessment_criterion() FROM service_role;
