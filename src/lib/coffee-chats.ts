import "server-only";

// The Join page offers coffee chats only once the coffee_chat_requests migration is in the
// database, so a form never goes live that can only fail. A head-only count with the service
// role reads no rows; any error (table missing, key missing, outage) hides the form.
export async function coffeeChatsAvailable() {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { error } = await createAdminClient().from("coffee_chat_requests").select("id", { count: "exact", head: true }).limit(1);
    return !error;
  } catch {
    return false;
  }
}
