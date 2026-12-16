-- This is a two-person exception for the open ballot only. Shared room and
-- member RPCs keep their original blind payloads, even for these two people.
create table rush.hash_live_observers (
  seat smallint primary key check (seat in (1, 2)),
  email_sha256 text unique not null check (length(email_sha256) = 64),
  observer_id uuid unique references rush.profiles(id) on delete set null
);
alter table rush.hash_live_observers enable row level security;
alter table rush.hash_live_observers force row level security;
revoke all on rush.hash_live_observers from public, anon, authenticated, service_role;

-- SHA-256 of the normalized university addresses, kept out of browser code.
-- Match the existing application UUID once through MECG's current Clerk
-- issuer. Legacy Supabase sign-ins can share the same address after cutover.
-- A display name, recycled address or newly assigned Owner role cannot
-- transfer a seat to another account.
insert into rush.hash_live_observers (seat, email_sha256) values
  (1, '283aa4cfc035864a7256a746b806564002b0dbb86d662e2b4eb549edc789fb16'),
  (2, '83483a604173b7a18d04157444fb959f6f2a927517714b2b90c7c58846bd1686');

-- The database owner can rerun this after provisioning a missing account.
-- Missing or ambiguous identities stay unbound. Never replace an existing pin.
create function rush.pin_hash_live_observers()
returns void language sql security invoker set search_path = ''
as $$
  update rush.hash_live_observers o set observer_id = matched.id
  from (
    select seat.seat, (array_agg(p.id))[1] as id
    from rush.hash_live_observers seat
    join rush.profiles p on encode(sha256(convert_to(p.primary_email, 'UTF8')), 'hex') = seat.email_sha256
    where p.active and exists (
      select 1 from rush.auth_identities i where i.app_user_id = p.id
        and i.issuer = 'https://clerk.mecgmichigan.com' and i.disabled_at is null
    )
    group by seat.seat having count(*) = 1
  ) matched
  where o.seat = matched.seat and o.observer_id is null;
$$;
revoke all on function rush.pin_hash_live_observers() from public, anon, authenticated, service_role;
select rush.pin_hash_live_observers();

create function rush.can_view_hash_live_split(target_cycle_id text)
returns boolean language sql stable security definer set search_path = ''
as $$
  -- One observer is a member. Never grant a management role or open up
  -- committee-only ballots to give that account its private view.
  select (
    rush.has_cycle_role(target_cycle_id, array['OWNER','BOARD']::rush.member_role[])
    or (
      rush.has_cycle_role(target_cycle_id, array['MEMBER']::rush.member_role[])
      and coalesce(rush.current_hash_stage(target_cycle_id) in ('SPEED_DATING','GROUP_CASE','FINAL'), false)
    )
  ) and exists (
      select 1 from rush.hash_live_observers o
      join rush.profiles p on p.id = o.observer_id
      join rush.auth_identities i on i.app_user_id = p.id
      where o.observer_id = rush.actor_id() and p.active
        and i.issuer = 'https://clerk.mecgmichigan.com' and i.disabled_at is null
        and i.issuer = trim(trailing '/' from (auth.jwt() ->> 'iss'))
        and i.subject = (auth.jwt() ->> 'sub')
        and encode(sha256(convert_to(p.primary_email, 'UTF8')), 'hex') = o.email_sha256
    );
$$;

create function rush.hash_live_split(target_cycle_id text, target_application_id text, expected_stage text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if rush.can_view_hash_live_split(target_cycle_id) is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Match the BLIND branch of hash_tally for one applicant. Calling the full
  -- room aggregate here would recount every other ballot on each refresh.
  -- STABLE keeps the gates and vote counts on the same statement snapshot.
  if expected_stage is null or rush.current_hash_stage(target_cycle_id) is distinct from expected_stage then
    return null;
  end if;
  if not exists (
    select 1
    from rush.applications a
    join rush.hash_ballot_openings o on o.application_id = a.id and o.stage = expected_stage
    cross join rush.hash_stage_rule(expected_stage) r
    where a.id = target_application_id and a.cycle_id = target_cycle_id
      and a.status = any(r.ballot_statuses)
      and a.status not in ('DRAFT','WITHDRAWN','REJECTED','OFFERED','WAITLISTED')
      and not exists (select 1 from rush.hash_ballot_seals s where s.application_id = a.id and s.stage = o.stage)
      and not exists (
        select 1 from rush.conflict_declarations cd
        where cd.application_id = a.id and cd.declarer_id = rush.actor_id()
      )
      and not exists (
        select 1 from rush.decisions d where d.application_id = a.id
          and d.status in ('PENDING','APPROVED','LOCKED','RELEASED')
      )
  ) then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'cycleId', target_cycle_id, 'applicationId', target_application_id, 'stage', expected_stage,
      'yes', count(*) filter (where v.vote = 'YES'),
      'unsure', count(*) filter (where v.vote = 'UNSURE'),
      'no', count(*) filter (where v.vote = 'NO'), 'total', count(*)
    )
    from rush.hash_votes v
    where v.cycle_id = target_cycle_id and v.application_id = target_application_id and v.stage = expected_stage
  );
end;
$$;
revoke all on function rush.can_view_hash_live_split(text), rush.hash_live_split(text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function rush.can_view_hash_live_split(text), rush.hash_live_split(text,text,text)
  to authenticated;
