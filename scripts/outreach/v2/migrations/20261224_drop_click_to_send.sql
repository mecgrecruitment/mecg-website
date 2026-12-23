-- Remove the retired click-to-send tables and fixed-date settings. Run as the
-- schema owner after the new website is live AND the t3-link sync tool has been
-- rebuilt from the same code: the old build of that tool joins dispatches and
-- follow_ups. It refuses to run while either table still holds a row.
begin;
set local search_path=mecg_outreach,pg_catalog;
do $$
declare t text; n bigint;
begin
  foreach t in array array['dispatches','follow_ups','confirmations'] loop
    if to_regclass('mecg_outreach.'||t) is not null then
      execute format('select count(*) from %I',t) into n;
      if n>0 then raise exception '% still holds % rows. Back them up and clear them first',t,n; end if;
    end if;
  end loop;
end $$;
drop trigger if exists clear_queue on settings;
drop function if exists clear_send_queue();
drop table if exists follow_ups;
drop table if exists dispatches;
drop table if exists confirmations;
drop function if exists guard_send();
drop function if exists guard_follow_up();
alter table settings
  drop column if exists wave,
  drop column if exists follow_up_day,
  drop column if exists return_offset;
commit;
