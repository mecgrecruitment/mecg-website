-- Foreign keys in a cross-table reference cycle are split out of their
-- table's file: each file loads atomically, so keeping them inline would
-- deadlock the loader (every file would need a table another pending file
-- creates). These statements apply once all referenced tables exist.

ALTER TABLE "rush"."applications"
  ADD CONSTRAINT "applications_cycle_id_fkey" FOREIGN KEY (cycle_id) REFERENCES rush.rush_cycles(id);
