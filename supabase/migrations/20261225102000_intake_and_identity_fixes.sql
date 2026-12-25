-- Safe to apply before or after the app deploy.
--
-- The application's contact address is the signed-in profile's address. The
-- argument is ignored: receipts and decisions must not go where a caller says.

CREATE OR REPLACE FUNCTION rush.submit_application(applicant_name text, applicant_contact text, preferred_name text DEFAULT NULL::text, phone text DEFAULT NULL::text, class_year text DEFAULT NULL::text, major text DEFAULT NULL::text, linkedin_url text DEFAULT NULL::text, resume_storage_path text DEFAULT NULL::text, answers jsonb DEFAULT '{}'::jsonb, consent boolean DEFAULT true, uniqname text DEFAULT NULL::text, college text DEFAULT NULL::text, grad_term text DEFAULT NULL::text, accessibility_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
declare
  actor uuid := rush.actor_id();
  normalized text;
  v_cycle_id text;
  open_cycle_id text;
  person_id text;
  application_id text;
  existing_status rush.application_status;
  existing_resume_path text;
  question_row rush.application_questions%rowtype;
  answer_text text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('submit:'||actor::text,0));
  select trim(p.primary_email) into applicant_contact from rush.profiles p where p.id = actor;
  normalized := lower(coalesce(applicant_contact, ''));
  if consent is not true then raise exception 'consent is required' using errcode = '22023'; end if;
  if char_length(trim(applicant_name)) not between 1 and 120 or char_length(normalized) not between 3 and 254 then
    raise exception 'invalid applicant details' using errcode = '22023';
  end if;
  if preferred_name is not null and char_length(trim(preferred_name)) not between 1 and 80 then raise exception 'invalid preferred name' using errcode='22023'; end if;
  if phone is not null and char_length(trim(phone)) not between 7 and 32 then raise exception 'invalid phone' using errcode='22023'; end if;
  if class_year is null or class_year not in ('FIRST_YEAR','SOPHOMORE','JUNIOR','SENIOR','GRADUATE') then raise exception 'invalid class year' using errcode='22023'; end if;
  if major is null or char_length(trim(major)) not between 1 and 120 then raise exception 'invalid major' using errcode='22023'; end if;
  if uniqname is null or lower(trim(uniqname)) !~ '^[a-z][a-z0-9]{1,15}$' then raise exception 'invalid uniqname' using errcode='22023'; end if;
  if college is null or college not in ('Engineering','LSA','Ross','Information','Stamps','Kinesiology','Nursing','Public Policy','Other') then raise exception 'invalid college' using errcode='22023'; end if;
  if grad_term is not null and char_length(trim(grad_term)) not between 1 and 40 then raise exception 'invalid graduation term' using errcode='22023'; end if;
  if accessibility_notes is not null and char_length(accessibility_notes) > 2000 then raise exception 'invalid accessibility notes' using errcode='22023'; end if;
  if linkedin_url is not null and (char_length(trim(linkedin_url)) not between 8 and 400 or trim(linkedin_url) !~* '^https?://[^[:space:]]+$') then raise exception 'invalid linkedin url' using errcode='22023'; end if;
  if jsonb_typeof(answers) <> 'object' or (select count(*) from jsonb_object_keys(answers)) > 50 then raise exception 'invalid answers' using errcode='22023'; end if;
  if exists (select 1 from jsonb_each(answers) x where char_length(x.key) > 80 or x.key !~ '^[a-z][a-z0-9_]*$' or jsonb_typeof(x.value) <> 'string') then raise exception 'invalid answers' using errcode='22023'; end if;
  if exists (select 1 from jsonb_each_text(answers) x where char_length(x.value) > 8000)
    or (select coalesce(sum(char_length(x.value)), 0) from jsonb_each_text(answers) x) > 40000 then
    raise exception 'answers too long' using errcode='22023';
  end if;
  if resume_storage_path is null or resume_storage_path !~ ('^' || actor::text || '/[A-Za-z0-9_-]+/(resume|[0-9a-f-]{36})\.pdf$') then raise exception 'invalid resume path' using errcode='22023'; end if;
  v_cycle_id := split_part(resume_storage_path,'/',2);

  select p.id into person_id from rush.pnms p where p.auth_user_id=actor for update;
  if person_id is not null then
    select a.id,a.status,a.resume_storage_path into application_id,existing_status,existing_resume_path from rush.applications a
    where a.pnm_id=person_id and a.cycle_id=v_cycle_id for update;
    if application_id is not null and existing_status not in ('DRAFT','NEEDS_INFO') then
      if resume_storage_path = actor::text || '/' || v_cycle_id || '/resume.pdf'
        or resume_storage_path = existing_resume_path then
        return jsonb_build_object('applicationId',application_id,'submittedNow',false);
      end if;
      raise exception 'invalid resume path' using errcode='22023';
    end if;
  end if;

  select c.id into open_cycle_id from rush.rush_cycles c
  where c.status = 'OPEN' and (c.opens_at is null or c.opens_at <= now()) and (c.closes_at is null or c.closes_at >= now())
  order by c.created_at desc limit 1;
  if open_cycle_id is null then raise exception 'applications are not open' using errcode = '55000'; end if;
  -- The old guard accepted a UUID-named resume only when it already equalled
  -- applications.resume_storage_path. On a first submission that column is
  -- null, so the comparison was null, the whole conjunction was null, and the
  -- IF fell through: the happy path worked by three-valued logic rather than by
  -- intent. Anyone whose row already carried a path -- a NEEDS_INFO
  -- resubmission, or an applicant who used the /applicant replace flow -- then
  -- uploaded a replacement, the fresh path no longer equalled the stored one,
  -- and submit raised 'invalid resume path' with no way out from the UI.
  --
  -- Authorize the path the way the storage policies and the
  -- applications_require_ready_resume trigger already do: the caller must own a
  -- live resume document at exactly that path in the open cycle. Ownership is
  -- derived from actor_id(), never trusted from the argument, and the partial
  -- unique indexes cap the caller at one READY plus one ATTACHED document per
  -- cycle, so this admits their own current resume and nothing else.
  if v_cycle_id <> open_cycle_id then raise exception 'invalid resume path' using errcode='22023'; end if;
  if resume_storage_path <> (actor::text || '/' || open_cycle_id || '/resume.pdf')
    and not exists (
      select 1 from rush.application_documents d
      where d.object_path = resume_storage_path
        and d.owner_user_id = actor
        and d.cycle_id = open_cycle_id
        and d.kind = 'RESUME'
        and d.status in ('READY','ATTACHED')
    ) then raise exception 'invalid resume path' using errcode='22023'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id='resumes' and o.name=resume_storage_path) then raise exception 'resume upload is required' using errcode='22023'; end if;
  if exists (select 1 from jsonb_object_keys(answers) as answer_key(key) where not exists (select 1 from rush.application_questions q where q.cycle_id=v_cycle_id and q.key=answer_key.key)) then raise exception 'unknown application answer' using errcode='22023'; end if;

  for question_row in select * from rush.application_questions q where q.cycle_id=v_cycle_id order by q.sort_order loop
    answer_text := nullif(trim(answers ->> question_row.key), '');
    if question_row.required and answer_text is null then raise exception 'missing answer for %', question_row.key using errcode='22023'; end if;
    if answer_text is not null and char_length(answer_text) > 8000 then raise exception 'answer too long' using errcode='22023'; end if;
    if question_row.input_type='select' and answer_text is not null and (
      jsonb_typeof(question_row.options)<>'array' or not exists (
        select 1 from jsonb_array_elements(question_row.options) configured(value)
        where jsonb_typeof(configured.value)='string' and configured.value #>> '{}' = answer_text
      )
    ) then raise exception 'invalid selection for %',question_row.key using errcode='22023'; end if;
    if question_row.input_type='url' and answer_text is not null and answer_text !~* '^https?://[^/?#[:space:]]+([/?#][^[:space:]]*)?$' then
      raise exception 'invalid url for %',question_row.key using errcode='22023';
    end if;
  end loop;

  if person_id is null then
    if exists (select 1 from rush.pnms p where p.normalized_contact=normalized and p.auth_user_id is distinct from actor) then raise exception 'contact belongs to another account' using errcode='23505'; end if;
    insert into rush.pnms (auth_user_id,name,contact,normalized_contact,preferred_name,phone,class_year,major,linkedin_url,uniqname,college,grad_term,accessibility_notes)
    values (actor,trim(applicant_name),trim(applicant_contact),normalized,nullif(trim(preferred_name),''),nullif(trim(phone),''),class_year,trim(major),nullif(trim(linkedin_url),''),lower(trim(uniqname)),college,nullif(trim(grad_term),''),nullif(trim(accessibility_notes),''))
    returning id into person_id;
  else
    update rush.pnms p set
      name=trim(applicant_name), contact=trim(applicant_contact), normalized_contact=normalized,
      preferred_name=coalesce(nullif(trim(submit_application.preferred_name),''),p.preferred_name),
      phone=coalesce(nullif(trim(submit_application.phone),''),p.phone), class_year=coalesce(submit_application.class_year,p.class_year),
      major=trim(submit_application.major), linkedin_url=coalesce(nullif(trim(submit_application.linkedin_url),''),p.linkedin_url),
      uniqname=lower(trim(submit_application.uniqname)), college=coalesce(submit_application.college,p.college),
      grad_term=coalesce(nullif(trim(submit_application.grad_term),''),p.grad_term),
      accessibility_notes=coalesce(nullif(trim(submit_application.accessibility_notes),''),p.accessibility_notes)
    where p.id=person_id;
  end if;
  if application_id is null then
    insert into rush.applications (pnm_id,cycle_id,status,submitted_at,resume_storage_path,draft_payload)
    values (person_id,v_cycle_id,'SUBMITTED',now(),resume_storage_path,null) returning id into application_id;
  else
    update rush.applications a set status='SUBMITTED',submitted_at=now(),resume_storage_path=submit_application.resume_storage_path,draft_payload=null
    where a.id=application_id;
  end if;
  delete from rush.application_responses r where r.application_id=application_id;
  insert into rush.application_responses (application_id,question_key,question_text,response_text)
  select application_id,q.key,q.prompt,trim(answers ->> q.key) from rush.application_questions q
  where q.cycle_id=v_cycle_id and nullif(trim(answers ->> q.key),'') is not null;
  insert into rush.audit_events (actor_id,cycle_id,action,resource,resource_id)
  values (actor,v_cycle_id,'APPLICATION_SUBMITTED','Application',application_id);
  return jsonb_build_object('applicationId',application_id,'submittedNow',true);
end;
$function$;

-- Another applicant may have typed this uniqname: check the student in without
-- one instead of failing on the unique index.

CREATE OR REPLACE FUNCTION rush.pnm_for_actor(actor uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  person_id text;
  profile_name text;
  profile_email text;
  derived_uniqname text;
begin
  if actor is null then return null; end if;
  select id into person_id from rush.pnms where auth_user_id = actor;
  if person_id is not null then return person_id; end if;

  select nullif(lower(trim(p.primary_email)), ''), nullif(trim(p.display_name), '')
    into profile_email, profile_name
  from rush.profiles p
  where p.id = actor;
  if profile_email is null or char_length(profile_email) not between 3 and 254 then
    raise exception 'profile contact required' using errcode = '42501';
  end if;

  -- Only a real uniqname, so the board can look a walk-up up by it at the table.
  -- Applications accept any typed uniqname, so it may already be taken.
  derived_uniqname := split_part(profile_email, '@', 1);
  if profile_email not like '%@umich.edu' or derived_uniqname !~ '^[a-z][a-z0-9]{1,15}$'
     or exists (select 1 from rush.pnms p where lower(p.uniqname) = derived_uniqname) then
    derived_uniqname := null;
  end if;

  -- Claim an unlinked record (interest signup, board-entered) rather than
  -- creating a second one: normalized_contact is unique, so the insert below
  -- would fail against it anyway.
  update rush.pnms set auth_user_id = actor, updated_at = now()
  where normalized_contact = profile_email and auth_user_id is null
  returning id into person_id;
  if person_id is not null then return person_id; end if;

  insert into rush.pnms (auth_user_id, name, contact, normalized_contact, uniqname)
  values (
    actor,
    left(coalesce(profile_name, profile_email), 120),
    profile_email,
    profile_email,
    derived_uniqname
  )
  on conflict (normalized_contact) do nothing
  returning id into person_id;
  if person_id is null then
    raise exception 'contact belongs to another account' using errcode = '23505';
  end if;
  return person_id;
end;
$function$;

-- A withdrawal blocks self check-in as it already blocks staff-assisted
-- check-in.

CREATE OR REPLACE FUNCTION rush.check_in(raw_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  event_row rush.events%rowtype;
  person_id text;
  inserted_count integer;
  checkin_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into event_row from rush.events
  where checkin_token_digest = encode(extensions.digest(raw_token, 'sha256'), 'hex') for update;
  if event_row.id is null or event_row.status <> 'PUBLISHED' then raise exception 'event not found' using errcode = 'P0002'; end if;
  if now() not between event_row.checkin_opens_at and event_row.checkin_closes_at then
    raise exception 'check-in is closed' using errcode = '42501';
  end if;
  if event_row.cycle_id is not null and exists (
    select 1 from rush.rush_cycles where id = event_row.cycle_id and status in ('CLOSED', 'ARCHIVED')
  ) then raise exception 'event not found' using errcode = 'P0002'; end if;
  if event_row.cycle_id is not null and exists (
    select 1 from rush.memberships where user_id = actor and cycle_id = event_row.cycle_id and active
  ) then
    insert into rush.member_checkins (member_id, event_id) values (actor, event_row.id)
    on conflict (member_id, event_id) do nothing returning id into checkin_id;
    get diagnostics inserted_count = row_count;
    if inserted_count = 1 then
      insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
      values (actor, event_row.cycle_id, 'MEMBER_CHECKED_IN', 'MemberCheckin', checkin_id);
    end if;
    return inserted_count = 0;
  end if;
  person_id := rush.pnm_for_actor(actor);
  if exists (
    select 1 from rush.applications a
    where a.pnm_id = person_id and a.cycle_id = event_row.cycle_id and a.status = 'WITHDRAWN'
  ) then raise exception 'withdrawn applications cannot check in' using errcode = '55000'; end if;
  insert into rush.checkins (pnm_id, event_id) values (person_id, event_row.id)
  on conflict (pnm_id, event_id) do nothing returning id into checkin_id;
  get diagnostics inserted_count = row_count;
  if inserted_count = 1 then
    insert into rush.audit_events (actor_id, cycle_id, action, resource, resource_id)
    values (actor, event_row.cycle_id, 'APPLICANT_CHECKED_IN', 'Checkin', checkin_id);
  end if;
  return inserted_count = 0;
end;
$function$;

-- Adding an applicant never renames someone who has signed in, and a rename of
-- any other record keeps the old name in the audit log.

CREATE OR REPLACE FUNCTION rush.add_applicant(target_cycle_id text, applicant_name text, applicant_contact text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare normalized text:=lower(trim(applicant_contact)); person_id text; application_id text; person_user uuid; previous_name text; rename jsonb:='{}'::jsonb; begin if not rush.has_cycle_capability(target_cycle_id,'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode='42501'; end if; if not exists(select 1 from rush.rush_cycles where id=target_cycle_id and status in ('DRAFT','OPEN','IN_PROCESS')) then raise exception 'cycle closed' using errcode='55000'; end if; if char_length(trim(applicant_name)) not between 1 and 120 or char_length(normalized) not between 3 and 254 then raise exception 'invalid applicant' using errcode='22023'; end if; select id,name,auth_user_id into person_id,previous_name,person_user from rush.pnms where normalized_contact=normalized for update; if person_id is null then insert into rush.pnms(name,contact,normalized_contact) values(trim(applicant_name),trim(applicant_contact),normalized) returning id into person_id; elsif person_user is null and previous_name<>trim(applicant_name) then update rush.pnms set name=trim(applicant_name) where id=person_id; rename:=jsonb_build_object('previousName',previous_name,'name',trim(applicant_name)); end if; insert into rush.applications(pnm_id,cycle_id,status,submitted_at) values(person_id,target_cycle_id,'IN_PROCESS',now()) on conflict(pnm_id,cycle_id) do update set updated_at=rush.applications.updated_at returning id into application_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(rush.actor_id(),target_cycle_id,'APPLICATION_ADDED','Application',application_id,rename); return application_id; end $function$;

-- A missing key made jsonb_typeof null, so {} passed every check.

CREATE OR REPLACE FUNCTION rush.update_screening_packet_content(target_packet_id text, revised_content jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare actor uuid:=rush.actor_id(); target_cycle text; begin select b.cycle_id into target_cycle from rush.screening_packets p join rush.screening_batches b on b.id=p.batch_id where p.id=target_packet_id and b.status='DRAFT'; if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if; if revised_content is null or jsonb_typeof(revised_content)<>'object' or revised_content->'responses' is null or jsonb_typeof(revised_content->'responses')<>'array' or octet_length(revised_content::text)>50000 then raise exception 'invalid packet content' using errcode='22023'; end if; if jsonb_array_length(revised_content->'responses')=0 then raise exception 'invalid packet content' using errcode='22023'; end if; if exists(select 1 from jsonb_array_elements(revised_content->'responses') x where jsonb_typeof(x)<>'object' or x->'question' is null or x->'answer' is null or jsonb_typeof(x->'question')<>'string' or jsonb_typeof(x->'answer')<>'string' or char_length(trim(x->>'question'))=0 or char_length(trim(x->>'answer'))=0 or char_length(x->>'question')>2000 or char_length(x->>'answer')>8000) then raise exception 'invalid response content' using errcode='22023'; end if; update rush.screening_packets set content=revised_content,content_hash=encode(extensions.digest(revised_content::text,'sha256'),'hex'),redaction_status='PENDING',approved_by=null,approved_at=null where id=target_packet_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(actor,target_cycle,'SCREENING_PACKET_REDACTED','ScreeningPacket',target_packet_id); end $function$;

-- A Clerk sync must not undo a profile that was deactivated by hand.

CREATE OR REPLACE FUNCTION rush.ensure_external_identity(identity_issuer text, identity_subject text, identity_email text, identity_display_name text, existing_app_user_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  canonical_issuer text := trim(trailing '/' from trim(identity_issuer));
  canonical_subject text := trim(identity_subject);
  normalized_email text := lower(trim(identity_email));
  safe_name text := left(coalesce(nullif(trim(identity_display_name), ''), split_part(normalized_email, '@', 1), 'MECG user'), 120);
  resolved_id uuid;
  ledger_email text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if canonical_issuer = '' or canonical_subject = '' or normalized_email = '' then
    raise exception 'issuer, subject, and email are required' using errcode = '22023';
  end if;

  select i.app_user_id into resolved_id
  from rush.auth_identities i
  where i.issuer = canonical_issuer and i.subject = canonical_subject;

  if resolved_id is not null then
    update rush.auth_identities
    set disabled_at = null, updated_at = now()
    where issuer = canonical_issuer and subject = canonical_subject;
    update rush.profiles
    set display_name = safe_name, primary_email = normalized_email, updated_at = now()
    where id = resolved_id;
    return resolved_id;
  end if;

  if existing_app_user_id is not null then
    select l.expected_email into ledger_email
    from rush.auth_migration_ledger l
    where l.source_user_id = existing_app_user_id
      and l.status in ('PREPARED', 'LINKED')
    for update;
    if ledger_email is null or ledger_email <> normalized_email then
      raise exception 'migration identity is not prepared' using errcode = '22023';
    end if;
    resolved_id := existing_app_user_id;
  else
    resolved_id := gen_random_uuid();
  end if;

  begin
    insert into rush.profiles (id, display_name, primary_email)
    values (resolved_id, safe_name, normalized_email)
    on conflict (id) do update
    set display_name = excluded.display_name,
        primary_email = excluded.primary_email,
        active = true,
        updated_at = now();

    insert into rush.auth_identities (issuer, subject, app_user_id)
    values (canonical_issuer, canonical_subject, resolved_id);
  exception when unique_violation then
    select i.app_user_id into resolved_id
    from rush.auth_identities i
    where i.issuer = canonical_issuer and i.subject = canonical_subject;
    if resolved_id is null then
      raise;
    end if;
  end;

  if existing_app_user_id is not null then
    update rush.auth_migration_ledger
    set provider_subject = canonical_subject, status = 'LINKED', linked_at = coalesce(linked_at, now()), updated_at = now()
    where source_user_id = existing_app_user_id;
  end if;
  perform rush.claim_membership_allowlist(resolved_id, normalized_email);
  return resolved_id;
end;
$function$;

-- An applicant may record only their own unconfirmed receipt. Anything else in
-- the Board's message history comes from recruitment staff.

CREATE OR REPLACE FUNCTION rush.log_message(target_application_id text, message_kind text, message_recipient text, message_subject text, was_delivered boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := rush.actor_id();
  app_row rush.applications%rowtype;
  message_id text;
begin
  if actor is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into app_row from rush.applications where id = target_application_id;
  if app_row.id is null then raise exception 'application missing' using errcode = 'P0002'; end if;

  -- Either the applicant themselves (the intake confirmation) or staff acting
  -- on the cycle (everything else).
  if not rush.has_cycle_role(app_row.cycle_id, array['BOARD','PANEL','OWNER','RECRUITMENT_COMMITTEE']::rush.member_role[])
    and not exists (
      select 1 from rush.pnms p
      where p.id = app_row.pnm_id and p.auth_user_id = actor
        and trim(message_kind) = 'APPLICATION_RECEIVED'
        and lower(trim(message_recipient)) = p.normalized_contact
        and was_delivered is not true
    ) then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into rush.messages (cycle_id, application_id, recipient, subject, kind, delivered)
  values (app_row.cycle_id, app_row.id, trim(message_recipient), trim(message_subject), trim(message_kind), coalesce(was_delivered, false))
  returning id into message_id;
  return message_id;
end;
$function$;
