import "server-only";

// The Join page offers coffee chats only once the coffee_chat_requests migration is in the
// database, so a form never goes live that can only fail. Any error (table missing, key missing,
// outage) hides the form. This must be a GET: supabase-js reports a HEAD 404 (missing table) as a
// success with status 204, which once put the form live before its table existed.
export async function coffeeChatsAvailable() {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { error } = await createAdminClient().from("coffee_chat_requests").select("id").limit(1);
    return !error;
  } catch {
    return false;
  }
}
