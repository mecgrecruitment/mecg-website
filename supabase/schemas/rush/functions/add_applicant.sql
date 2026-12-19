CREATE OR REPLACE FUNCTION rush.add_applicant (
  target_cycle_id   text,
  applicant_name    text,
  applicant_contact text
)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$ declare normalized text:=lower(trim(applicant_contact)); person_id text; application_id text; begin if not rush.has_cycle_capability(target_cycle_id,'APPLICANT_OPERATIONS') then raise exception 'forbidden' using errcode='42501'; end if; if not exists(select 1 from rush.rush_cycles where id=target_cycle_id and status in ('DRAFT','OPEN','IN_PROCESS')) then raise exception 'cycle closed' using errcode='55000'; end if; if char_length(trim(applicant_name)) not between 1 and 120 or char_length(normalized) not between 3 and 254 then raise exception 'invalid applicant' using errcode='22023'; end if; select id into person_id from rush.pnms where normalized_contact=normalized; if person_id is null then insert into rush.pnms(name,contact,normalized_contact) values(trim(applicant_name),trim(applicant_contact),normalized) returning id into person_id; else update rush.pnms set name=trim(applicant_name) where id=person_id; end if; insert into rush.applications(pnm_id,cycle_id,status,submitted_at) values(person_id,target_cycle_id,'IN_PROCESS',now()) on conflict(pnm_id,cycle_id) do update set updated_at=rush.applications.updated_at returning id into application_id; insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id) values(rush.actor_id(),target_cycle_id,'APPLICATION_ADDED','Application',application_id); return application_id; end $function$;

GRANT EXECUTE ON FUNCTION "rush"."add_applicant"(text, text, text) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."add_applicant"(text, text, text) FROM PUBLIC;
