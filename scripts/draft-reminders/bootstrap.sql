-- Minimal stand-ins for the tables rush.pending_reminders reads. Synthetic only.
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('test.role', true), ''), 'anon')$$;
create schema rush;
create table rush.rush_cycles(id text primary key, name text, status text, closes_at timestamptz);
create table rush.profiles(id uuid primary key, active boolean default true, display_name text, primary_email text);
create table rush.pnms(id text primary key, name text, auth_user_id uuid references rush.profiles(id));
create table rush.applications(id text primary key, pnm_id text references rush.pnms(id), cycle_id text references rush.rush_cycles(id), status text);
create table rush.rounds(id text primary key, name text, status text, closes_at timestamptz);
create table rush.evaluation_assignments(id text primary key, round_id text references rush.rounds(id), evaluator_id uuid references rush.profiles(id), status text);
create table rush.reminders_sent(id text primary key default gen_random_uuid()::text, kind text, subject_id text, recipient_id uuid, unique (kind, subject_id, recipient_id));
