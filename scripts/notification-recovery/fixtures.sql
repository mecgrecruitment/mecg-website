-- Fixture columns added by later templates, independent of those templates'
-- other business rules. The original table, indexes, RLS and grants are real.
alter table rush.notification_outbox
  alter column decision_id drop not null,
  drop constraint notification_outbox_template_key_check,
  add column event_id text,
  add column round_participation_id text,
  add column evaluation_assignment_id text;
insert into rush.notification_outbox
(id, cycle_id, application_id, recipient, template_key, idempotency_key, status, attempt_count,
 last_error_category, created_at, last_attempt_at, next_attempt_at)
select k, case when k='elsewhere' then 'other' else 'cycle' end, 'application',
  'synthetic@example.invalid', 'APPLICATION_RECEIVED', 'notification:' || k,
  state, attempts, error_code, now() - age, now() - age, now() + delay
from (values
  ('interrupted','PROCESSING',5,null,interval '12 minutes',interval '-2 minutes'),
  ('expired-key','PENDING',1,'TIMEOUT',interval '1 day',interval '-12 hours'),
  ('active','PROCESSING',5,null,interval '3 minutes',interval '7 minutes'),
  ('safe-reclaim','PROCESSING',1,null,interval '12 minutes',interval '-2 minutes'),
  ('new','PENDING',0,null,interval '0',interval '-1 minute'),
  ('rejection','FAILED',1,'HTTP_422',interval '36 hours',interval '0'),
  ('elsewhere','FAILED',1,'NOT_CONFIGURED',interval '1 hour',interval '0'),
  ('manual-limit','FAILED',8,'NOT_CONFIGURED',interval '1 hour',interval '0')
) f(k,state,attempts,error_code,age,delay);
