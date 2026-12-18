import { budgetCommands } from "@/lib/budget/commands";
import { createCommandRegistry } from "@/lib/kernel/command";

// Every command reachable through POST /api/cmd/[name]. A module adds its
// `defineCommand({ name, input, rpc })` entries here.
export const commands = createCommandRegistry(budgetCommands);
