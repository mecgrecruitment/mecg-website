CREATE OR REPLACE FUNCTION rush.cmd_submit_application (
  p_command_id          uuid,
  p_expected_revision   uuid,
  p_cycle_id            text,
  p_applicant_name      text,
  p_applicant_contact   text,
  p_preferred_name      text    DEFAULT NULL::text,
  p_phone               text    DEFAULT NULL::text,
  p_class_year          text    DEFAULT NULL::text,
  p_major               text    DEFAULT NULL::text,
  p_linkedin_url        text    DEFAULT NULL::text,
  p_resume_storage_path text    DEFAULT NULL::text,
  p_answers             jsonb   DEFAULT '{}'::jsonb,
  p_consent             boolean DEFAULT true,
  p_uniqname            text    DEFAULT NULL::text,
  p_college             text    DEFAULT NULL::text,
  p_grad_term           text    DEFAULT NULL::text,
  p_accessibility_notes text    DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_actor uuid := rush.actor_id();
  v_replay jsonb;
  v_existing rush.applications%rowtype;
  v_result jsonb;
  v_application text;
  v_event bigint;
begin
  if v_actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  v_replay := rush.kernel_begin(p_command_id, 'application.submit', rush.kernel_input_hash(jsonb_build_array(p_expected_revision, p_cycle_id, p_applicant_name, p_applicant_contact, p_preferred_name, p_phone, p_class_year, p_major, p_linkedin_url, p_resume_storage_path, p_answers, p_consent, p_uniqname, p_college, p_grad_term, p_accessibility_notes)));
  if v_replay is not null then return v_replay; end if;
  if p_cycle_id is null then raise exception 'draft precondition required' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('application-draft:' || v_actor::text, 0));
  select a.* into v_existing
  from rush.applications a join rush.pnms p on p.id = a.pnm_id
  where p.auth_user_id = v_actor and a.cycle_id = p_cycle_id
  for update of a;
  if found then
    -- A committed submission wins over retry preconditions: a lost acknowledgement
    -- must never duplicate the submission or its receipt job.
    if v_existing.submitted_at is not null and v_existing.status not in ('DRAFT', 'NEEDS_INFO') then
      v_result := jsonb_build_object('applicationId', v_existing.id, 'submittedNow', false);
      perform rush.kernel_finish(p_command_id, v_result);
      return v_result;
    end if;
    if v_existing.draft_revision is distinct from p_expected_revision then
      raise exception 'draft revision conflict' using errcode = '40001',
        detail = jsonb_build_object('kind', 'conflict', 'draft', rush.application_draft())::text;
    end if;
  elsif p_expected_revision is not null then
    raise exception 'draft revision conflict' using errcode = '40001',
      detail = jsonb_build_object('kind', 'conflict', 'draft', null)::text;
  end if;

  if not exists (select 1 from rush.rush_cycles c where c.id = p_cycle_id
    and c.status = 'OPEN' and (c.opens_at is null or c.opens_at <= now())
    and (c.closes_at is null or c.closes_at >= now())) then
    raise exception 'applications are not open' using errcode = '55000';
  end if;

  v_result := rush.submit_application(p_applicant_name, p_applicant_contact, p_preferred_name,
    p_phone, p_class_year, p_major, p_linkedin_url, p_resume_storage_path, p_answers, p_consent,
    p_uniqname, p_college, p_grad_term, p_accessibility_notes);
  v_application := v_result->>'applicationId';
  if not exists (select 1 from rush.applications a where a.id = v_application and a.cycle_id = p_cycle_id) then
    raise exception 'application cycle changed' using errcode = '55000';
  end if;

  if coalesce((v_result->>'submittedNow')::boolean, false) then
    v_event := rush.kernel_emit(p_command_id, 'application.submit', 'application', v_application,
      'application.submitted', jsonb_build_object('cycleId', p_cycle_id), p_cycle_id);
    perform rush.application_receipt_enqueue(v_application);
    update rush.job set source_event_id = v_event
    where idempotency_key = 'application-received:' || v_application and source_event_id is null;
  end if;
  perform rush.kernel_finish(p_command_id, v_result);
  return v_result;
end;
$function$;

GRANT EXECUTE
  ON FUNCTION "rush"."cmd_submit_application"(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text)
  TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."cmd_submit_application"(uuid, uuid, text, text, text, text, text, text, text, text, text, jsonb, boolean, text, text, text, text) FROM PUBLIC;
