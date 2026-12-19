CREATE OR REPLACE FUNCTION rush.recuse_screening_assignment (
  target_assignment_id text,
  recusal_reason       text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid:=rush.actor_id(); packet text; application text; batch text; target_cycle text; replacement uuid;
begin
  if char_length(trim(recusal_reason)) not between 5 and 1000 then raise exception 'reason required' using errcode='22023'; end if;
  select a.packet_id,p.application_id,p.batch_id,b.cycle_id into packet,application,batch,target_cycle from rush.screening_assignments a join rush.screening_packets p on p.id=a.packet_id join rush.screening_batches b on b.id=p.batch_id
  join rush.screening_reviewers sr on sr.batch_id=b.id and sr.reviewer_id=a.reviewer_id and sr.active
  where a.id=target_assignment_id and a.reviewer_id=actor and a.status='ASSIGNED' and b.status='PUBLISHED'
    and rush.is_eligible_screening_reviewer(b.cycle_id,actor) for update of a;
  if packet is null then raise exception 'assignment not found' using errcode='P0002'; end if;
  insert into rush.conflict_declarations(application_id,declarer_id,reason) values(application,actor,trim(recusal_reason)) on conflict(application_id,declarer_id) do update set reason=excluded.reason;
  update rush.screening_assignments set status='RECUSED',updated_at=now() where id=target_assignment_id;
  select sr.reviewer_id into replacement from rush.screening_reviewers sr where sr.batch_id=batch and sr.active
    and rush.is_eligible_screening_reviewer(target_cycle,sr.reviewer_id)
    and not exists(select 1 from rush.screening_assignments x where x.packet_id=packet and x.reviewer_id=sr.reviewer_id)
    and not exists(select 1 from rush.conflict_declarations c where c.application_id=application and c.declarer_id=sr.reviewer_id)
    and (select count(*) from rush.screening_assignments x join rush.screening_packets p2 on p2.id=x.packet_id where p2.batch_id=batch and x.reviewer_id=sr.reviewer_id and x.status<>'RECUSED')<sr.capacity
  order by (select count(*) from rush.screening_assignments x join rush.screening_packets p2 on p2.id=x.packet_id where p2.batch_id=batch and x.reviewer_id=sr.reviewer_id and x.status<>'RECUSED'),random() limit 1;
  if replacement is null then raise exception 'no eligible replacement reviewer exists for this packet; the recusal cannot be completed' using errcode='55000'; end if;
  insert into rush.screening_assignments(packet_id,reviewer_id) values(packet,replacement);
  insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata) values(actor,target_cycle,'SCREENING_RECUSED','ScreeningAssignment',target_assignment_id,jsonb_build_object('replacementCreated',replacement is not null));
end $function$;

GRANT EXECUTE ON FUNCTION "rush"."recuse_screening_assignment"(text, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."recuse_screening_assignment"(text, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.recuse_screening_assignment(text, text) FROM authenticated;
