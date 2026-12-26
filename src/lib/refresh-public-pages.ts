import { revalidatePath } from "next/cache";
import { operationalLog } from "@/lib/operational-log";

// Public pages are cached for 60 seconds. After a saved change to cycles, events
// or projects, mark them all so the next visit renders again. The rush banner sits
// in the shared layout, so every public page can be affected. The save has already
// happened by now: a failed refresh is logged and the 60 second window still applies.
export function refreshPublicPages() {
  try {
    revalidatePath("/", "layout");
  } catch {
    operationalLog("warn", { event: "public_pages.refresh_failed" });
  }
}
