CREATE POLICY "storage_resumes_applicant_delete" ON "storage"."objects"
  FOR DELETE
  TO "authenticated"
  USING (((bucket_id = 'resumes'::text) AND (EXISTS ( SELECT 1
   FROM rush.application_documents d
  WHERE ((d.object_path = objects.name) AND (d.owner_user_id = rush.actor_id()) AND (d.status = ANY (ARRAY['PENDING'::text, 'REJECTED'::text, 'SUPERSEDED'::text])))))));

CREATE POLICY "storage_resumes_applicant_insert" ON "storage"."objects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((bucket_id = 'resumes'::text) AND (EXISTS ( SELECT 1
   FROM rush.application_documents d
  WHERE ((d.object_path = objects.name) AND (d.owner_user_id = rush.actor_id()) AND (d.status = 'PENDING'::text) AND (d.created_at >= (now() - '01:00:00'::interval)))))));

CREATE POLICY "storage_resumes_catalog_select" ON "storage"."objects"
  FOR SELECT
  TO "authenticated"
  USING (((bucket_id = 'resumes'::text) AND rush.can_read_resume_storage(name)));
