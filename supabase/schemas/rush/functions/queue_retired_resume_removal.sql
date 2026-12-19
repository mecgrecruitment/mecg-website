CREATE OR REPLACE FUNCTION rush.queue_retired_resume_removal()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
begin
  perform rush.job_enqueue(
    'storage.resume_cleanup',
    jsonb_build_object('document_id', new.id, 'cycle_id', new.cycle_id),
    rush.resume_cleanup_due(new.created_at),
    'resume-cleanup:' || rush.kernel_input_hash(to_jsonb(new.id))
  );
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."queue_retired_resume_removal"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."queue_retired_resume_removal"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.queue_retired_resume_removal() FROM authenticated;

REVOKE ALL ON FUNCTION rush.queue_retired_resume_removal() FROM service_role;
