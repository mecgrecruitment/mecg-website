CREATE OR REPLACE FUNCTION rush.enqueue_reminders()
  RETURNS integer
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  r jsonb;
  v_claimed text;
  v_count integer := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(rush.pending_reminders(), '[]'::jsonb)) loop
    insert into rush.reminders_sent (kind, subject_id, recipient_id)
    values (r->>'kind', r->>'subjectId', (r->>'recipientId')::uuid)
    on conflict on constraint reminders_sent_kind_subject_id_recipient_id_key do nothing
    returning id into v_claimed;
    if v_claimed is null then continue; end if;
    perform rush.job_enqueue('mail.reminder',
      jsonb_build_object('kind', r->>'kind', 'email', r->>'email', 'name', r->>'name',
                         'detail', r->>'detail', 'due_at', r->>'dueAt'),
      now(), 'reminder:' || (r->>'kind') || ':' || (r->>'subjectId') || ':' || (r->>'recipientId'), 8, null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."enqueue_reminders"() TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."enqueue_reminders"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.enqueue_reminders() FROM authenticated;
