CREATE OR REPLACE FUNCTION rush.update_screening_packet_content (
  target_packet_id text,
  revised_content  jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$ declare actor uuid:=rush.actor_id(); target_cycle text; begin select b.cycle_id into target_cycle from rush.screening_packets p join rush.screening_batches b on b.id=p.batch_id where p.id=target_packet_id and b.status='DRAFT'; if target_cycle is null or not rush.has_cycle_capability(target_cycle,'SCREENING_ADMINISTRATION') then raise exception 'forbidden' using errcode='42501'; end if; if jsonb_typeof(revised_content)<>'object' or jsonb_typeof(revised_content->'responses')<>'array' or octet_length(revised_content::text)>50000 then raise exception 'invalid packet content' using errcode='22023'; end if; if exists(select 1 from jsonb_array_elements(revised_content->'responses') x where jsonb_typeof(x)<>'object' or jsonb_typeof(x->'question')<>'string' or jsonb_typeof(x->'answer')<>'string' or char_length(trim(x->>'question'))=0 or char_length(trim(x->>'answer'))=0 or char_length(x->>'question')>2000 or char_length(x->>'answer')>8000) then raise exception 'invalid response content' using errcode='22023'; end if; update rush.screening_packets set content=revised_content,content_hash=encode(extensions.digest(revised_content::text,'sha256'),'hex'),redaction_status='PENDING',approved_by=null,approved_at=null where id=target_packet_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(actor,target_cycle,'SCREENING_PACKET_REDACTED','ScreeningPacket',target_packet_id); end $function$;

GRANT EXECUTE ON FUNCTION "rush"."update_screening_packet_content"(text, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."update_screening_packet_content"(text, jsonb) FROM PUBLIC;
