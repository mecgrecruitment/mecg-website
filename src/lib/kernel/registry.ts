import { createCommandRegistry } from "@/lib/kernel/command";

// Every command reachable through POST /api/cmd/[name]. Empty on purpose until
// the first module (step 3, Budget) ports onto the kernel: add
// `defineCommand({ name, input, rpc })` entries here.
export const commands = createCommandRegistry([]);
