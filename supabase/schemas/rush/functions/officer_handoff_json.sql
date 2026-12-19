CREATE OR REPLACE FUNCTION rush.officer_handoff_json (
  h rush.officer_handoffs
)
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object(
  'id',h.id,'roleTitle',h.role_title,
  'outgoingId',h.outgoing_id,'outgoingName',(select p.display_name from rush.profiles p where p.id=h.outgoing_id),
  'incomingId',h.incoming_id,'incomingName',(select p.display_name from rush.profiles p where p.id=h.incoming_id),
  'dueOn',h.due_on::text,'status',h.status,'notes',h.notes,
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'kind',i.kind,'label',i.label,'detail',i.detail,'done',i.done_at is not null,
    'doneAt',i.done_at,'doneByName',(select p.display_name from rush.profiles p where p.id=i.done_by)) order by i.position)
   from rush.officer_handoff_items i where i.handoff_id=h.id),'[]'::jsonb),
  'access',jsonb_build_object('outgoing',rush.officer_handoff_access(h.outgoing_id),
   'incoming',case when h.incoming_id is null then null else rush.officer_handoff_access(h.incoming_id) end),
  'revision',h.revision,'completedAt',h.completed_at,'createdAt',h.created_at,'updatedAt',h.updated_at,
  'createdByName',(select p.display_name from rush.profiles p where p.id=h.created_by),
  'updatedByName',(select p.display_name from rush.profiles p where p.id=h.updated_by));
$function$;

GRANT EXECUTE ON FUNCTION "rush"."officer_handoff_json"(rush.officer_handoffs) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."officer_handoff_json"(rush.officer_handoffs) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.officer_handoff_json(rush.officer_handoffs) FROM authenticated;
