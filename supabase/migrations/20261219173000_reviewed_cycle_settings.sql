-- A settings edit in another tab must not silently replace the reviewed
-- dates, questions or phase. Issue separate comparison values for the two
-- editors so a date correction cannot invalidate an unrelated prompt draft.
create function rush.cycle_settings_snapshot(target_cycle_id text)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  c rush.rush_cycles%rowtype;
  questions jsonb;
  window_data jsonb;
  prompts jsonb;
begin
  if rush.actor_id() is null or rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into c from rush.rush_cycles where id=target_cycle_id;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  questions := rush.cycle_application_questions(target_cycle_id);
  if jsonb_typeof(questions) is distinct from 'array' then
    raise exception 'questions unavailable' using errcode = '55000';
  end if;
  window_data := jsonb_build_array(c.id, c.status, c.opens_at, c.closes_at);
  prompts := jsonb_build_array(c.id, c.status, questions);
  return jsonb_build_object(
    'cycleId', c.id, 'status', c.status, 'opensAt', c.opens_at, 'closesAt', c.closes_at,
    'questions', questions,
    'windowRevision', encode(sha256(convert_to(window_data::text, 'UTF8')), 'hex'),
    'questionsRevision', encode(sha256(convert_to(prompts::text, 'UTF8')), 'hex'),
    'phaseRevision', encode(sha256(convert_to((window_data || prompts)::text, 'UTF8')), 'hex')
  );
end;
$$;

-- Preserve the policy checks and audit events of the existing writers.
-- A revision is a comparison value. It never confers permission.
create function rush.save_cycle_settings(target_cycle_id text, expected_revision text, change jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  action_name text := change->>'action';
  revision_field text;
  snapshot jsonb;
  new_status rush.cycle_status;
begin
  if rush.actor_id() is null or rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  revision_field := case action_name when 'SET_CYCLE_WINDOW' then 'windowRevision'
    when 'SET_APPLICATION_QUESTIONS' then 'questionsRevision' when 'SET_CYCLE_STATUS' then 'phaseRevision' end;
  if revision_field is null or expected_revision is null then
    raise exception 'invalid settings request' using errcode = '22023';
  end if;
  perform 1 from rush.rush_cycles where id=target_cycle_id for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  snapshot := rush.cycle_settings_snapshot(target_cycle_id);
  if snapshot->>revision_field is distinct from expected_revision then
    raise exception 'cycle settings changed' using errcode = '55000';
  end if;
  if action_name = 'SET_CYCLE_WINDOW' then
    perform rush.set_cycle_application_window(target_cycle_id,
      (change->>'opensAt')::timestamptz, (change->>'closesAt')::timestamptz);
  elsif action_name = 'SET_APPLICATION_QUESTIONS' then
    if jsonb_typeof(change->'questions') is distinct from 'array' then
      raise exception 'invalid questions' using errcode = '22023';
    end if;
    -- Wait out an in-flight write on an existing draft before the original
    -- writer checks whether the first submission has locked the questions.
    perform 1 from rush.applications where cycle_id=target_cycle_id and status='DRAFT' order by id for update;
    perform rush.set_application_questions(target_cycle_id, change->'questions');
  else
    new_status := (change->>'status')::rush.cycle_status;
    if new_status is null or new_status::text = snapshot->>'status' then
      raise exception 'invalid cycle transition' using errcode = '55000';
    end if;
    perform rush.set_cycle_status(target_cycle_id, new_status);
  end if;
  snapshot := rush.cycle_settings_snapshot(target_cycle_id);
  return jsonb_build_object('cycleId',target_cycle_id,'action',action_name,
    'previousRevision',expected_revision,'revision',snapshot->>revision_field,'status',snapshot->>'status');
end;
$$;
-- The older helpers still enforce policy, but do not take a revision.
-- Only the new boundary should accept an interactive edit.
revoke execute on function rush.set_cycle_application_window(text,timestamptz,timestamptz),
  rush.set_application_questions(text,jsonb), rush.set_cycle_status(text,rush.cycle_status)
  from public, anon, authenticated;
revoke all on function rush.cycle_settings_snapshot(text), rush.save_cycle_settings(text,text,jsonb)
  from public, anon, service_role;
grant execute on function rush.cycle_settings_snapshot(text), rush.save_cycle_settings(text,text,jsonb)
  to authenticated;
