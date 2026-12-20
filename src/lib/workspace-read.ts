import "server-only";
import { operationalLog } from "@/lib/operational-log";

// Supporting reads may fail independently. Session and permission failures
// always go to the route boundary. Never log a provider message or row data.
export function reportWorkspaceReadError(error: unknown, cycleId: string, resource: string) {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (code === "28000" || code === "42501" || code === "PGRST301" || code === "PGRST302" || code === "PGRST303") throw error;
  operationalLog("warn", {
    event: "workspace.read_unavailable", cycleId, resource,
    code: typeof code === "string" && /^[A-Z0-9]{4,12}$/.test(code) ? code : "UNAVAILABLE",
  });
}

export async function optionalWorkspaceRead<T>(cycleId: string, resource: string, read: Promise<T>) {
  try {
    return await read;
  } catch (error) {
    reportWorkspaceReadError(error, cycleId, resource);
    return null;
  }
}

// Use an immutable, unique id cursor. Offset pages can skip records when
// another operator updates the roster. Return no partial counts on failure.
export async function readWorkspaceRows<T extends { id: string }>(
  page: (after: string | null, size: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const pageSize = 1_000;
  const rows: T[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const { data, error } = await page(after, pageSize);
    if (error) throw error;
    if (!Array.isArray(data) || data.length > pageSize) throw new Error("Invalid workspace page");
    for (const row of data) {
      if (!row.id || seen.has(row.id)) throw new Error("Invalid workspace cursor");
      seen.add(row.id);
      rows.push(row);
    }
    if (data.length < pageSize) return rows;
    after = data[data.length - 1].id;
  }
}
