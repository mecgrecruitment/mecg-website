CREATE OR REPLACE FUNCTION rush.job_drain_ping()
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  v_url text;
  v_secret text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return 'unavailable';
  end if;
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'job_drain_url' limit 1;
  select s.decrypted_secret into v_secret from vault.decrypted_secrets s where s.name = 'job_drain_secret' limit 1;
  if coalesce(trim(v_url), '') = '' or coalesce(trim(v_secret), '') = '' then
    return 'unconfigured';
  end if;
  if v_url !~ '^https://[^/]+' and v_url !~ '^http://(localhost|127\.0\.0\.1|host\.docker\.internal)(:[0-9]+)?(/|$)' then
    return 'invalid_url';
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000);
  return 'sent';
end;
$function$;

GRANT EXECUTE ON FUNCTION "rush"."job_drain_ping"() TO "postgres";

REVOKE ALL ON FUNCTION "rush"."job_drain_ping"() FROM PUBLIC;

REVOKE ALL ON FUNCTION rush.job_drain_ping() FROM authenticated;

REVOKE ALL ON FUNCTION rush.job_drain_ping() FROM service_role;
