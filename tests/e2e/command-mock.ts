import type { Request } from "@playwright/test";

// The operator controls post to `/api/cmd/<name>` (the retired `/api/admin/rush` router's
// actions are commands now). A mocked command names itself in the URL, so a test reads the
// command from there and answers with the kernel envelope.

export const COMMAND_ROUTE = "**/api/cmd/**";

export function commandName(request: Request): string {
  return decodeURIComponent(new URL(request.url()).pathname.split("/").pop() ?? "");
}

/** What the command was sent: its name beside the payload. */
export function commandBody(request: Request): { command: string } & Record<string, unknown> {
  return { command: commandName(request), ...(request.postDataJSON() as Record<string, unknown>) };
}

/** A successful command answer, as `POST /api/cmd/[name]` returns it. */
export function commandOk(result: unknown = {}, status = 200) {
  return { status, json: { ok: true, commandId: "00000000-0000-4000-8000-000000000000", result } };
}
