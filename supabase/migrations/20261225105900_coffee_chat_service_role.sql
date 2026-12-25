-- APPLY ONLY AFTER the app that calls request_coffee_chat with the service-role
-- client is deployed. Before that, the Join page's coffee chat form would fail.
--
-- The anon key ships to every browser, so a direct call skipped the route's
-- per-address limit.
revoke execute on function rush.request_coffee_chat(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function rush.request_coffee_chat(text, text, text, text, text, text) to service_role;
