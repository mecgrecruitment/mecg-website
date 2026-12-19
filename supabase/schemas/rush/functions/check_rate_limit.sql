CREATE OR REPLACE FUNCTION rush.check_rate_limit (
  p_bucket text
)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_count int;
  v_max int;
  v_window_seconds int;
  v_prefix text := split_part(p_bucket, ':', 1);
begin
  v_max := case v_prefix
    when 'login' then 10
    when 'login-email' then 10
    when 'signup' then 5
    when 'forgot-password' then 5
    when 'forgot-password-email' then 5
    when 'apply' then 10
    when 'apply-ip' then 500
    when 'apply-draft' then 1200
    when 'apply-draft-ip' then 60000
    when 'resume-upload' then 15
    when 'resume-finalize' then 30
    when 'headshot-upload' then 15
    when 'interest' then 10
    when 'link-visit' then 120
    when 'site-event' then 900
    when 'board-message' then 10
    else 5
  end;
  v_window_seconds := case v_prefix
    when 'login' then 900
    when 'login-email' then 900
    when 'signup' then 3600
    when 'forgot-password' then 3600
    when 'forgot-password-email' then 3600
    when 'apply' then 3600
    when 'apply-ip' then 3600
    when 'apply-draft' then 3600
    when 'apply-draft-ip' then 3600
    when 'resume-upload' then 900
    when 'resume-finalize' then 900
    when 'headshot-upload' then 900
    when 'interest' then 3600
    when 'link-visit' then 3600
    when 'site-event' then 3600
    when 'board-message' then 3600
    else 300
  end;

  insert into rush.rate_limits (bucket, count, window_start)
  values (p_bucket, 1, now())
  on conflict (bucket) do update
    set count = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                 then 1 else rush.rate_limits.count + 1 end,
        window_start = case when rush.rate_limits.window_start < now() - (v_window_seconds || ' seconds')::interval
                        then now() else rush.rate_limits.window_start end
  returning count into v_count;
  return v_count <= v_max;
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."check_rate_limit"(text) TO "postgres", "service_role";

REVOKE ALL ON FUNCTION "rush"."check_rate_limit"(text) FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.check_rate_limit(text) FROM authenticated;
