-- Foreign keys in a cross-table reference cycle are split out of their
-- table's file: each file loads atomically, so keeping them inline would
-- deadlock the loader (every file would need a table another pending file
-- creates). These statements apply once all referenced tables exist.

ALTER TABLE "rush"."rush_cycles"
  ADD CONSTRAINT "rush_cycles_hash_presenting_application_id_fkey" FOREIGN KEY (hash_presenting_application_id) REFERENCES rush.applications(id) ON DELETE SET NULL;
