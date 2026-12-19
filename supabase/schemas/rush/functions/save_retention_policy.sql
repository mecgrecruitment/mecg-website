CREATE OR REPLACE FUNCTION rush.save_retention_policy (
  target_category   text,
  months            integer,
  expected_revision integer
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare row_now rush.retention_policies%rowtype;
begin
 if not rush.is_any_owner() then raise exception 'Owner access required' using errcode='42501'; end if;
 if months is not null and months not between 1 and 240 then raise exception 'Keep for 1 to 240 months, or leave blank' using errcode='22023'; end if;
 select * into row_now from rush.retention_policies where category=target_category for update;
 if not found then raise exception 'Unknown retention category' using errcode='22023'; end if;
 if expected_revision is distinct from row_now.revision then raise exception 'This policy changed. Reload before saving.' using errcode='40001'; end if;
 if row_now.keep_months is not distinct from months then return jsonb_build_object('revision',row_now.revision,'changed',false); end if;
 update rush.retention_policies set keep_months=months, revision=revision+1, updated_at=now(), updated_by=rush.actor_id()
 where category=target_category returning * into row_now;
 insert into rush.audit_events(actor_id,cycle_id,action,resource,resource_id,metadata)
 values(rush.actor_id(),null,'RETENTION_POLICY_CHANGED','RetentionPolicy',target_category,jsonb_build_object('keepMonths',months,'revision',row_now.revision));
 return jsonb_build_object('revision',row_now.revision,'changed',true);
end; $function$;

GRANT EXECUTE ON FUNCTION "rush"."save_retention_policy"(text, integer, integer) TO "authenticated", "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."save_retention_policy"(text, integer, integer) FROM PUBLIC;
