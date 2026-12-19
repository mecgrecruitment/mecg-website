CREATE OR REPLACE FUNCTION rush.save_placement (
  target_id         uuid,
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
 board boolean;
 old rush.placements%rowtype;
 r rush.placements%rowtype;
 changed text[] := '{}';
 k text;
 person text;
begin
 if not rush.alumni_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 board := rush.alumni_is_board();
 if expected_revision is null or expected_revision<0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) j where j not in ('kind','year','employer','role','cityKey','personName'))
  or (select count(*) from jsonb_object_keys(payload))<>6
  or jsonb_typeof(payload->'year')<>'number'
  or exists(select 1 from jsonb_each(payload) e where e.key<>'year' and (jsonb_typeof(e.value)<>'string' or (e.value #>> '{}') ~ '^\s|\s$')) then
  raise exception 'Invalid placement form' using errcode='22023'; end if;
 if payload->>'kind' not in ('INTERNSHIP','FULL_TIME') then raise exception 'Choose internship or full-time' using errcode='22023'; end if;
 if (payload->>'year') !~ '^[0-9]{4}$' or (payload->>'year')::int < 2015 or (payload->>'year')::int > extract(year from now())::int + 2 then
  raise exception 'Choose a year from 2015 to two years from now' using errcode='22023'; end if;
 if payload->>'employer'='' then raise exception 'Add the employer' using errcode='22023'; end if;
 if char_length(payload->>'employer')>120 or char_length(payload->>'role')>120 or char_length(payload->>'personName')>120 then
  raise exception 'Shorten the longer fields' using errcode='22023'; end if;
 if payload->>'cityKey' not in (
  'ann-arbor-mi', 'detroit-mi', 'dearborn-mi', 'troy-mi', 'auburn-hills-mi',
  'southfield-mi', 'warren-mi', 'novi-mi', 'livonia-mi', 'grand-rapids-mi',
  'lansing-mi', 'kalamazoo-mi', 'midland-mi', 'flint-mi', 'benton-harbor-mi',
  'traverse-city-mi', 'chicago-il', 'milwaukee-wi', 'madison-wi', 'minneapolis-mn',
  'columbus-oh', 'cleveland-oh', 'cincinnati-oh', 'toledo-oh', 'indianapolis-in',
  'columbus-in', 'st-louis-mo', 'kansas-city-mo', 'omaha-ne', 'des-moines-ia',
  'pittsburgh-pa', 'new-york-ny', 'jersey-city-nj', 'newark-nj', 'princeton-nj',
  'stamford-ct', 'greenwich-ct', 'hartford-ct', 'boston-ma', 'cambridge-ma',
  'providence-ri', 'philadelphia-pa', 'buffalo-ny', 'rochester-ny', 'baltimore-md',
  'bethesda-md', 'washington-dc', 'arlington-va', 'mclean-va', 'richmond-va',
  'charlotte-nc', 'raleigh-nc', 'atlanta-ga', 'nashville-tn', 'louisville-ky',
  'miami-fl', 'tampa-fl', 'orlando-fl', 'jacksonville-fl', 'new-orleans-la',
  'houston-tx', 'dallas-tx', 'fort-worth-tx', 'austin-tx', 'san-antonio-tx',
  'bentonville-ar', 'oklahoma-city-ok', 'denver-co', 'boulder-co', 'salt-lake-city-ut',
  'phoenix-az', 'las-vegas-nv', 'los-angeles-ca', 'irvine-ca', 'san-diego-ca',
  'san-francisco-ca', 'palo-alto-ca', 'san-jose-ca', 'oakland-ca', 'sacramento-ca',
  'portland-or', 'seattle-wa', 'redmond-wa', 'honolulu-hi', 'anchorage-ak',
  'toronto-on', 'windsor-on', 'montreal-qc', 'vancouver-bc', 'mexico-city',
  'sao-paulo', 'london', 'dublin', 'paris', 'amsterdam',
  'frankfurt', 'munich', 'stuttgart', 'zurich', 'madrid',
  'milan', 'tel-aviv', 'dubai', 'mumbai', 'bengaluru',
  'new-delhi', 'singapore', 'hong-kong', 'shanghai', 'beijing',
  'seoul', 'tokyo', 'sydney'
 ) then
  raise exception 'Choose a city from the list' using errcode='22023'; end if;
 person := payload->>'personName';
 if person<>'' and not board then raise exception 'Only the board can add someone else' using errcode='42501'; end if;

 if target_id is null then
  if expected_revision<>0 then raise exception 'Invalid revision' using errcode='22023'; end if;
  if person='' then
   -- Serialize additions for this member before counting their existing entries.
   perform 1 from rush.profiles where id=actor for no key update;
   if (select count(*) from rush.placements where profile_id=actor)>=12 then
    raise exception 'You already have 12 entries. Remove an old one first.' using errcode='22023';
   end if;
  end if;
  insert into rush.placements(profile_id,person_name,kind,year,employer,role,city_key,created_by)
  values(case when person='' then actor end,person,payload->>'kind',(payload->>'year')::int,payload->>'employer',payload->>'role',payload->>'cityKey',actor)
  returning * into r;
  insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
  values(actor,'PLACEMENT_ADDED','Placement',r.id::text,jsonb_build_object('boardEntry',r.profile_id is null,'revision',r.revision));
  return rush.placement_json(r);
 end if;

 select * into old from rush.placements where id=target_id for update;
 -- Someone else's own row is reported as missing; board entries are only the board's.
 if not found or (old.profile_id is not null and old.profile_id<>actor) or (old.profile_id is null and not board) then
  raise exception 'Entry not found' using errcode='P0002'; end if;
 if (old.profile_id is null) <> (person<>'') then
  raise exception 'Invalid placement form' using errcode='22023'; end if;
 if old.revision<>expected_revision then raise exception 'This entry changed since you opened it. Reload before saving.' using errcode='55000'; end if;
 foreach k in array array['kind','year','employer','role','cityKey','personName'] loop
  if payload->>k <> (case k when 'kind' then old.kind when 'year' then old.year::text when 'employer' then old.employer
   when 'role' then old.role when 'cityKey' then old.city_key else old.person_name end) then changed := array_append(changed,k); end if;
 end loop;
 if cardinality(changed)=0 then return rush.placement_json(old); end if;
 update rush.placements set kind=payload->>'kind', year=(payload->>'year')::int, employer=payload->>'employer', role=payload->>'role',
  city_key=payload->>'cityKey', person_name=person, revision=revision+1, updated_at=now()
  where id=old.id returning * into r;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PLACEMENT_UPDATED','Placement',r.id::text,
  jsonb_build_object('boardEntry',r.profile_id is null,'changed',to_jsonb(changed),'revision',r.revision));
 return rush.placement_json(r);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_placement"(uuid, integer, jsonb) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_placement"(uuid, integer, jsonb) FROM PUBLIC;
