CREATE OR REPLACE FUNCTION rush.create_client_feedback_link (
  target_project_id text,
  target_cycle_id   text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); d rush.project_delivery%rowtype; existing rush.client_feedback%rowtype;
 raw_token text := encode(extensions.gen_random_bytes(32),'hex'); expires timestamptz := now() + interval '30 days';
begin
 if not rush.engagement_is_board() or target_cycle_id is null
  or not rush.has_cycle_role(target_cycle_id,array['BOARD','OWNER']::rush.member_role[]) then
  raise exception 'Board access in this cycle required' using errcode='42501'; end if;
 select * into d from rush.project_delivery where project_id=target_project_id for update;
 if not found or d.status<>'CLOSED' then raise exception 'Close the project before asking for feedback' using errcode='22023'; end if;
 if not exists(select 1 from rush.project_members pm
  join rush.memberships m on m.user_id=pm.user_id join rush.profiles p on p.id=pm.user_id
  where pm.project_id=d.project_id and pm.user_id=d.lead_id and m.cycle_id=target_cycle_id
   and m.active and p.active and m.role in ('MEMBER','BOARD','PANEL','OWNER') for key share of pm) then
  raise exception 'Assign a staffed lead who is an active member of this cycle first' using errcode='22023'; end if;
 select * into existing from rush.client_feedback where project_id=target_project_id for update;
 if found and existing.submitted_at is not null then raise exception 'Feedback already received for this project' using errcode='55000'; end if;
 insert into rush.client_feedback(project_id,cycle_id,lead_id,token_digest,expires_at,requested_at,requested_by)
 values(target_project_id,target_cycle_id,d.lead_id,rush.client_feedback_digest(raw_token),expires,now(),actor)
 on conflict(project_id) do update set cycle_id=excluded.cycle_id, lead_id=excluded.lead_id, token_digest=excluded.token_digest,
  expires_at=excluded.expires_at, requested_at=excluded.requested_at, requested_by=excluded.requested_by;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(actor,target_cycle_id,'CLIENT_FEEDBACK_LINK_CREATED','Project',target_project_id,
  jsonb_build_object('replacedPrevious',existing.project_id is not null,'leadId',d.lead_id,'expiresAt',expires));
 return jsonb_build_object('token',raw_token,'expiresAt',expires,'feedback',rush.client_feedback_json(target_project_id));
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."create_client_feedback_link"(text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."create_client_feedback_link"(text, text) FROM PUBLIC;
