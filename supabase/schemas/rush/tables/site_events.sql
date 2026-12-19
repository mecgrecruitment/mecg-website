CREATE TABLE "rush"."site_events" (
  "id"             bigint                   GENERATED ALWAYS AS IDENTITY NOT NULL,
  "at"             timestamp with time zone NOT NULL DEFAULT now(),
  "kind"           text                     NOT NULL,
  "visitor_id"     uuid                     NOT NULL,
  "session_id"     uuid                     NOT NULL,
  "page_id"        uuid                     NOT NULL,
  "path"           text                     NOT NULL,
  "name"           text,
  "label"          text,
  "value"          double precision,
  "referrer_host"  text,
  "source"         text,
  "utm_source"     text,
  "utm_medium"     text,
  "utm_campaign"   text,
  "device"         text,
  "browser"        text,
  "os"             text,
  "country"        text,
  "region"         text,
  "city"           text,
  "screen_w"       integer,
  "viewport_w"     integer,
  "language"       text,
  "timezone"       text,
  "is_new_visitor" boolean,
  "engaged_ms"     integer,
  "scroll_pct"     smallint,
  CONSTRAINT "site_events_browser_check" CHECK ((char_length(browser) <= 40)),
  CONSTRAINT "site_events_city_check" CHECK ((char_length(city) <= 80)),
  CONSTRAINT "site_events_country_check" CHECK ((char_length(country) <= 2)),
  CONSTRAINT "site_events_device_check" CHECK ((device = ANY (ARRAY['desktop'::text, 'mobile'::text, 'tablet'::text]))),
  CONSTRAINT "site_events_engaged_ms_check" CHECK (((engaged_ms >= 0) AND (engaged_ms <= 86400000))),
  CONSTRAINT "site_events_kind_check" CHECK ((kind = ANY (ARRAY['pageview'::text, 'engage'::text, 'click'::text, 'vital'::text, 'event'::text, 'error'::text]))),
  CONSTRAINT "site_events_label_check" CHECK ((char_length(label) <= 200)),
  CONSTRAINT "site_events_language_check" CHECK ((char_length(language) <= 16)),
  CONSTRAINT "site_events_name_check" CHECK ((char_length(name) <= 80)),
  CONSTRAINT "site_events_os_check" CHECK ((char_length(os) <= 40)),
  CONSTRAINT "site_events_path_check" CHECK (((char_length(path) >= 1) AND (char_length(path) <= 300))),
  CONSTRAINT "site_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "site_events_referrer_host_check" CHECK ((char_length(referrer_host) <= 120)),
  CONSTRAINT "site_events_region_check" CHECK ((char_length(region) <= 64)),
  CONSTRAINT "site_events_screen_w_check" CHECK (((screen_w >= 0) AND (screen_w <= 20000))),
  CONSTRAINT "site_events_scroll_pct_check" CHECK (((scroll_pct >= 0) AND (scroll_pct <= 100))),
  CONSTRAINT "site_events_source_check" CHECK ((char_length(source) <= 48)),
  CONSTRAINT "site_events_timezone_check" CHECK ((char_length(timezone) <= 64)),
  CONSTRAINT "site_events_utm_campaign_check" CHECK ((char_length(utm_campaign) <= 80)),
  CONSTRAINT "site_events_utm_medium_check" CHECK ((char_length(utm_medium) <= 80)),
  CONSTRAINT "site_events_utm_source_check" CHECK ((char_length(utm_source) <= 80)),
  CONSTRAINT "site_events_viewport_w_check" CHECK (((viewport_w >= 0) AND (viewport_w <= 20000)))
);

ALTER TABLE "rush"."site_events"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "rush"."site_events"
  FORCE ROW LEVEL SECURITY;

CREATE INDEX site_events_at_idx ON rush.site_events USING btree (at);

CREATE INDEX site_events_kind_at_idx ON rush.site_events USING btree (kind, at);

CREATE INDEX site_events_session_idx ON rush.site_events USING btree (session_id, at);

CREATE POLICY "site_events_board_read" ON "rush"."site_events"
  FOR SELECT
  TO "authenticated"
  USING ((EXISTS ( SELECT 1
   FROM rush.actor_cycles_with_role(ARRAY['BOARD'::rush.member_role, 'OWNER'::rush.member_role]) actor_cycles_with_role(actor_cycles_with_role))));

GRANT SELECT ON TABLE "rush"."site_events" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "rush"."site_events" TO "postgres", "service_role";
