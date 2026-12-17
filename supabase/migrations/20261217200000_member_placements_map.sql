-- Placements map: where members are interning or working, by summer, shown on
-- a map inside the signed-in workspace. Never public; the site sends nothing.
--
-- A placement is one internship or full-time job: kind, year, employer,
-- optional role, and a city key from src/lib/placement-map/cities.ts. The API and RPC both
-- check the key against that catalog. One
-- person may have several (last summer, this summer, a full-time offer).
--
-- Two kinds of row:
--  * A member's own row (profile_id set). The name shown is their current
--    profile name. Only that member can edit it; the board can remove it.
--  * A board entry (profile_id null, person_name set) for someone the board
--    is recording, such as a past member without an account. Any active BOARD
--    or OWNER member can add, edit or remove board entries.
-- The board cannot edit a member's own row, so a member's entry always says
-- what they wrote.
--
-- Access is only through the actor-checked functions below. RLS is forced
-- with no policies and there are no table grants. Readers and writers are the
-- same people as the alumni directory (rush.alumni_is_member: any active
-- member except PANEL alone). Removing your own row needs only a signed-in
-- profile, so leaving the club never blocks taking yourself off the map.
-- The map also reads opted-in alumni directory listings; it shows only fields
-- those people already chose to share with members.
-- Audit metadata records the kind of row, changed field names and revision,
-- never employer, role, city or name values.
create table rush.placements (
 id uuid primary key default gen_random_uuid(),
 profile_id uuid references rush.profiles(id) on delete cascade,
 person_name text not null default '' check (char_length(person_name) <= 120 and person_name !~ '^\s|\s$'),
 kind text not null check (kind in ('INTERNSHIP','FULL_TIME')),
 year integer not null check (year between 2015 and 2100),
 employer text not null check (char_length(employer) between 1 and 120 and employer !~ '^\s|\s$'),
 role text not null default '' check (char_length(role) <= 120 and role !~ '^\s|\s$'),
 city_key text not null check (city_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(city_key) <= 60),
 created_by uuid references rush.profiles(id) on delete set null,
 revision integer not null default 1 check (revision >= 1),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((profile_id is null) = (person_name <> ''))
);
create index placements_profile_idx on rush.placements(profile_id);
alter table rush.placements enable row level security;
alter table rush.placements force row level security;
revoke all on rush.placements from public, anon, authenticated;

create function rush.placement_json(r rush.placements) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'id',r.id,'isMine',r.profile_id is not distinct from rush.actor_id(),'isBoardEntry',r.profile_id is null,
  'name',case when r.profile_id is null then r.person_name else (select p.display_name from rush.profiles p where p.id=r.profile_id) end,
  'kind',r.kind,'year',r.year,'employer',r.employer,'role',r.role,'cityKey',r.city_key,
  'revision',r.revision,'updatedAt',r.updated_at);
$$;

-- Everything the map shows: placements, plus alumni directory listings that
-- share an employer or a city (only the fields the map uses).
create function rush.placements_map() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not rush.alumni_is_member() then raise exception 'Active membership required' using errcode='42501'; end if;
 return jsonb_build_object(
  'canManageAll',rush.alumni_is_board(),
  'entries',coalesce((select jsonb_agg(rush.placement_json(r) order by r.year desc, lower(r.employer), r.id) from rush.placements r),'[]'::jsonb),
  'alumni',coalesce((select jsonb_agg(jsonb_build_object(
    'id',a.id,'name',(select p.display_name from rush.profiles p where p.id=a.profile_id),
    'employer',a.employer,'role',a.job_title,'location',a.location,'gradTerm',a.grad_term) order by a.id)
   from rush.alumni_listings a where a.employer<>'' and a.location<>''),'[]'::jsonb));
end; $$;

-- Adds (target_id null, expected_revision 0) or edits (target_id, its
-- revision) a placement. personName '' means the caller's own row; a
-- personName means a board entry, which only the board may write.
create function rush.save_placement(target_id uuid, expected_revision integer, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
end; $$;

-- Deletes a placement: the caller's own (any signed-in profile), or any
-- placement for an active board member. Others' ids are reported as missing.
create function rush.remove_placement(target_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 actor uuid := rush.actor_id();
 r rush.placements%rowtype;
begin
 if actor is null or not exists(select 1 from rush.profiles p where p.id=actor) then
  raise exception 'Sign in to remove an entry' using errcode='42501'; end if;
 if target_id is null then raise exception 'Invalid entry' using errcode='22023'; end if;
 select * into r from rush.placements where id=target_id for update;
 if not found or (r.profile_id is distinct from actor and not rush.alumni_is_board()) then
  raise exception 'Entry not found' using errcode='P0002'; end if;
 delete from rush.placements where id=target_id;
 insert into rush.audit_events(actor_id,action,resource,resource_id,metadata)
 values(actor,'PLACEMENT_REMOVED','Placement',r.id::text,
  jsonb_build_object('boardEntry',r.profile_id is null,'byOwner',r.profile_id is not distinct from actor,'revision',r.revision));
 return true;
end; $$;

revoke all on function rush.placement_json(rush.placements), rush.placements_map(), rush.save_placement(uuid,integer,jsonb),
 rush.remove_placement(uuid) from public, anon, authenticated;
grant execute on function rush.placements_map(), rush.save_placement(uuid,integer,jsonb), rush.remove_placement(uuid) to authenticated;
