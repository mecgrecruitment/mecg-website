CREATE OR REPLACE FUNCTION rush.save_alumni_listing (
  expected_revision integer,
  payload           jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
 actor uuid := rush.actor_id();
 old rush.alumni_listings%rowtype;
 r rush.alumni_listings%rowtype;
 changed text[] := '{}';
 k text;
begin
 if not rush.alumni_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision<0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) j where j not in ('gradTerm','major','employer','jobTitle','location','linkedinUrl','contactEmail','note'))
  or (select count(*) from jsonb_object_keys(payload))<>8
  or exists(select 1 from jsonb_each(payload) e where jsonb_typeof(e.value)<>'string' or (e.value #>> '{}') ~ '^\s|\s$') then
  raise exception 'Invalid listing form' using errcode='22023'; end if;
 if char_length(payload->>'gradTerm')>40 or char_length(payload->>'major')>120 or char_length(payload->>'employer')>120
  or char_length(payload->>'jobTitle')>120 or char_length(payload->>'location')>120 or char_length(payload->>'note')>500 then
  raise exception 'Shorten the longer fields' using errcode='22023'; end if;
 if payload->>'linkedinUrl'<>'' and (char_length(payload->>'linkedinUrl')>300 or payload->>'linkedinUrl' !~* '^https://([a-z0-9-]+\.)?linkedin\.com/[^[:space:]]*$') then
  raise exception 'The LinkedIn link must be a full https://linkedin.com address' using errcode='22023'; end if;
 if payload->>'contactEmail'<>'' and (char_length(payload->>'contactEmail')>254 or payload->>'contactEmail' !~ '^[^][:space:]@?&,;%"<>()[\\/]+@[^][:space:]@?&,;%"<>()[\\/]+\.[^][:space:]@?&,;%"<>()[\\/]+$') then
  raise exception 'Check the email address' using errcode='22023'; end if;

 select * into old from rush.alumni_listings where profile_id=actor for update;
 if not found then
  if expected_revision<>0 then raise exception 'Your listing was removed since you opened it. Reload before saving.' using errcode='55000'; end if;
  -- A concurrent first save for the same person loses on the unique key.
  insert into rush.alumni_listings(profile_id,grad_term,major,employer,job_title,location,linkedin_url,contact_email,note)
  values(actor,payload->>'gradTerm',payload->>'major',payload->>'employer',payload->>'jobTitle',payload->>'location',
   payload->>'linkedinUrl',payload->>'contactEmail',payload->>'note')
  on conflict (profile_id) do nothing
  returning * into r;
  if r.id is null then raise exception 'Your listing changed since you opened it. Reload before saving.' using errcode='55000'; end if;
  insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
  values(actor,'ALUMNI_LISTING_ADDED','AlumniListing',r.id::text,
   jsonb_build_object('shared',to_jsonb(rush.alumni_shared_fields(r)),'revision',r.revision));
  return rush.alumni_listing_json(r);
 end if;

 if old.revision<>expected_revision then raise exception 'Your listing changed since you opened it. Reload before saving.' using errcode='55000'; end if;
 foreach k in array array['gradTerm','major','employer','jobTitle','location','linkedinUrl','contactEmail','note'] loop
  if payload->>k <> (case k when 'gradTerm' then old.grad_term when 'major' then old.major when 'employer' then old.employer
   when 'jobTitle' then old.job_title when 'location' then old.location when 'linkedinUrl' then old.linkedin_url
   when 'contactEmail' then old.contact_email else old.note end) then changed := array_append(changed,k); end if;
 end loop;
 -- Saving an unchanged form is not a new revision and leaves no audit entry.
 if cardinality(changed)=0 then return rush.alumni_listing_json(old); end if;
 update rush.alumni_listings set grad_term=payload->>'gradTerm', major=payload->>'major', employer=payload->>'employer',
  job_title=payload->>'jobTitle', location=payload->>'location', linkedin_url=payload->>'linkedinUrl',
  contact_email=payload->>'contactEmail', note=payload->>'note', revision=revision+1, updated_at=now()
  where id=old.id returning * into r;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'ALUMNI_LISTING_UPDATED','AlumniListing',r.id::text,
  jsonb_build_object('shared',to_jsonb(rush.alumni_shared_fields(r)),'changed',to_jsonb(changed),'revision',r.revision));
 return rush.alumni_listing_json(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_alumni_listing"(integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_alumni_listing"(integer, jsonb) FROM PUBLIC;
