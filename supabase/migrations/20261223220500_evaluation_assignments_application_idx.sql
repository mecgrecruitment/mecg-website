-- The Hash page and applicant file read assignments by application. The unique
-- key starts with round_id, so each applicant scanned the whole table.
create index if not exists evaluation_assignments_application_idx
  on rush.evaluation_assignments (application_id);
