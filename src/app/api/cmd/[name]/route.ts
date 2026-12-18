import { currentUser } from "@/lib/auth";
import { checkRateLimitStatus } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createCommandHandler, type CommandRpcClient } from "@/lib/kernel/command";
import { commands } from "@/lib/kernel/registry";

export const dynamic = "force-dynamic";

// The user's own Clerk-backed client: the command runs as them, so
// rush.actor_id() and authz_require() see the real caller.
const handle = createCommandHandler(commands, {
  currentUser,
  createClient: async () => (await createClient()) as unknown as CommandRpcClient,
  checkRateLimitStatus,
});

export async function POST(request: Request, context: { params: Promise<{ name: string }> }) {
  return handle(request, await context.params);
}
