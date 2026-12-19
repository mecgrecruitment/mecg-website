CREATE TABLE "rush"."checkins" (
  "id"             text                     NOT NULL DEFAULT (gen_random_uuid())::text,
  "pnm_id"         text                     NOT NULL,
  "event_id"       text                     NOT NULL,
  "checked_in_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "checkin_method" text                     NOT NULL DEFAULT 'SELF_SERVICE'::text,
  "checked_in_by"  uuid,
  "reason_code"    text,
  CONSTRAINT "checkins_method_details_check"
    CHECK ((((checkin_method = 'SELF_SERVICE'::text) AND (checked_in_by IS NULL) AND (reason_code IS NULL)) OR ((checkin_method = 'STAFF_ASSISTED'::text) AND (checked_in_by IS
    NOT NULL) AND (reason_code = ANY (ARRAY['NO_CAMERA'::text, 'CONNECTIVITY_FAILURE'::text, 'QR_FAILURE'::text, 'SIGN_IN_UNAVAILABLE'::text, 'ACCESSIBILITY_SUPPORT'::text]))))),
  CONSTRAINT "checkins_pkey" PRIMARY KEY (id),
  CONSTRAINT "checkins_pnm_id_event_id_key" UNIQUE (pnm_id, event_id),
  CONSTRAINT "checkins_event_id_fkey" FOREIGN KEY (event_id) REFERENCES rush.events(id),
  CONSTRAINT "checkins_pnm_id_fkey" FOREIGN KEY (pnm_id) REFERENCES rush.pnms(id),
  CONSTRAINT "checkins_checked_in_by_fkey" FOREIGN KEY (checked_in_by) REFERENCES rush.profiles(id)
);

ALTER TABLE "rush"."checkins"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."checkins"
  FORCE ROW LEVEL SECURITY;

CREATE POLICY "checkins_read_cycle_staff" ON "rush"."checkins"
  FOR SELECT
  TO "authenticated"
  USING
    ((rush.event_cycle_id(event_id) IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'PANEL'::rush.member_role, 'OWNER'::rush.member_role,
    'RECRUITMENT_COMMITTEE'::rush.member_role]) AS actor_cycles_with_role)));

CREATE POLICY "checkins_read_owner_or_board" ON "rush"."checkins"
  FOR SELECT
  TO "authenticated"
  USING (((EXISTS ( SELECT 1
   FROM rush.pnms p
  WHERE ((p.id = checkins.pnm_id) AND (p.auth_user_id = ( SELECT rush.actor_id() AS actor_id))))) OR (EXISTS ( SELECT 1
   FROM rush.events e
  WHERE ((e.id = checkins.event_id) AND (e.cycle_id IS
    NOT NULL) AND (e.cycle_id IN ( SELECT rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) AS actor_cycles_with_role)))))));

GRANT SELECT ON TABLE "rush"."checkins" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."checkins" TO "postgres", "service_role";
