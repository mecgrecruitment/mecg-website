CREATE OR REPLACE FUNCTION rush.save_my_staffing_availability (
  target_cycle_id       text,
  expected_revision     integer,
  weekly_hours          integer,
  skills                jsonb,
  preferred_project_ids jsonb,
  notes                 text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare actor uuid := rush.actor_id(); clean_skills text[]; clean_projects text[]; clean_notes text; saved_revision integer;
begin
 if target_cycle_id is null or not rush.staffing_is_member(target_cycle_id) then
  raise exception 'Active membership required' using errcode='42501'; end if;
 if expected_revision is null or expected_revision<0 then raise exception 'Invalid revision' using errcode='22023'; end if;
 if weekly_hours is null or weekly_hours not between 0 and 40 then
  raise exception 'Weekly hours must be a whole number from 0 to 40.' using errcode='22023'; end if;
 -- Nested so array functions only run once the value is known to be an array.
 if skills is null or jsonb_typeof(skills)<>'array' then
  raise exception 'List up to 12 skills, each 1 to 40 characters.' using errcode='22023'; end if;
 if jsonb_array_length(skills)>12
  or exists(select 1 from jsonb_array_elements(skills) s where case when jsonb_typeof(s)<>'string' then true else char_length(btrim(s#>>'{}')) not between 1 and 40 end) then
  raise exception 'List up to 12 skills, each 1 to 40 characters.' using errcode='22023'; end if;
 -- Trim and drop case-insensitive duplicates, keeping the first spelling and order.
 select coalesce(array_agg(v order by first_at),'{}') into clean_skills from (
  select (array_agg(btrim(s.value#>>'{}') order by s.ordinality))[1] as v, min(s.ordinality) as first_at
  from jsonb_array_elements(skills) with ordinality s group by lower(btrim(s.value#>>'{}'))) d;
 if preferred_project_ids is null or jsonb_typeof(preferred_project_ids)<>'array' then
  raise exception 'Choose up to 3 different projects.' using errcode='22023'; end if;
 if jsonb_array_length(preferred_project_ids)>3
  or exists(select 1 from jsonb_array_elements(preferred_project_ids) p where jsonb_typeof(p)<>'string')
  or (select count(distinct p) from jsonb_array_elements_text(preferred_project_ids) p)<>jsonb_array_length(preferred_project_ids) then
  raise exception 'Choose up to 3 different projects.' using errcode='22023'; end if;
 select coalesce(array_agg(p.value order by p.ordinality),'{}') into clean_projects from jsonb_array_elements_text(preferred_project_ids) with ordinality p;
 if exists(select 1 from unnest(clean_projects) u(pid) where not exists(select 1 from rush.projects pr where pr.id=u.pid)) then
  raise exception 'A chosen project no longer exists. Reload and choose again.' using errcode='22023'; end if;
 clean_notes := btrim(coalesce(notes,''));
 if char_length(clean_notes)>500 then raise exception 'Notes must be 500 characters or fewer.' using errcode='22023'; end if;

 if expected_revision=0 then
  insert into rush.staffing_availability(cycle_id,user_id,weekly_hours,skills,preferred_project_ids,notes)
  values(target_cycle_id,actor,weekly_hours,clean_skills,clean_projects,clean_notes)
  on conflict do nothing returning revision into saved_revision;
 else
  update rush.staffing_availability a set weekly_hours=save_my_staffing_availability.weekly_hours, skills=clean_skills,
   preferred_project_ids=clean_projects, notes=clean_notes, revision=a.revision+1, updated_at=now()
  where a.cycle_id=target_cycle_id and a.user_id=actor and a.revision=expected_revision
  returning a.revision into saved_revision;
 end if;
 if saved_revision is null then
  raise exception 'Your availability changed in another tab. Reload before saving.' using errcode='55000'; end if;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(actor,target_cycle_id,'STAFFING_AVAILABILITY_SAVED','StaffingAvailability',actor::text,jsonb_build_object('revision',saved_revision));
 return jsonb_build_object('cycleId',target_cycle_id) || rush.staffing_availability_json(target_cycle_id, actor);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_my_staffing_availability"(text, integer, integer, jsonb, jsonb, text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_my_staffing_availability"(text, integer, integer, jsonb, jsonb, text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.save_my_staffing_availability(text, integer, integer, jsonb, jsonb, text) FROM authenticated;
