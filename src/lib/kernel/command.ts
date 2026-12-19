import { randomUUID } from "node:crypto";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  mapRpcErrorVerbose,
  rateLimitRouteResponse,
  readJsonBody,
  requestReference,
  routeJsonResponse,
} from "@/lib/api-route";

// One typed registry behind `POST /api/cmd/[name]`. A command is an input
// validator plus the name of a Postgres function that does the whole job
// (kernel_begin → authz_require → version check → write → kernel_emit). The
// route owns the transport concerns only: auth, body bound, validation, an
// idempotency key, rate limit and error mapping.
//
// SQL convention for `rpc`: the function takes `p_command_id uuid` first and
// returns jsonb. It raises 42501 (not allowed), 40001 with the current snapshot
// as JSON in DETAIL (version conflict), P0001 (rule broken, message safe to
// show; DETAIL may be a JSON object, returned to the client as `detail`) or 22023
// (bad input).

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };
export type Validator<T> = (input: unknown) => Validation<T>;

type RpcError = { code?: string; message?: string; details?: string | null };
export type CommandRpcResult = { data: unknown; error: RpcError | null };
export type CommandFailure = { status: number; body: Record<string, unknown>; code?: string };
type Functions = Database["rush"]["Functions"];
type CandidateRpc = Extract<keyof Functions, `cmd_${string}` | "transition_cycle" | "transition_round">;
export type CommandRpcName = {
  [Name in CandidateRpc]: Functions[Name] extends { Args: { p_command_id: string }; Returns: Json } ? Name : never;
}[CandidateRpc];
export type CommandArguments<Name extends CommandRpcName> = Name extends CommandRpcName
  ? Omit<Functions[Name]["Args"], "p_command_id"> & { p_command_id?: never }
  : never;
type CallerRpcName = CommandRpcName | "authz_has";

export type CommandRpcClient = {
  rpc<Name extends CallerRpcName>(fn: Name, args: Functions[NoInfer<Name>]["Args"]): PromiseLike<CommandRpcResult>;
};
export type CommandContext = {
  userId: string;
  commandId: string;
  client: CommandRpcClient;
};

type Preparation<Name extends CommandRpcName, State> =
  | { ok: true; args: CommandArguments<Name>; state: State }
  | ({ ok: false } & CommandFailure);

export type CommandDefinition<Input, Name extends CommandRpcName, State = unknown> = {
  name: string;
  input: Validator<Input>;
  rpc: Name;
  /** Per-actor throttle. The bucket becomes `${bucket}:${actorId}`. */
  rateLimit?: { bucket: string };
  /** Request body cap in bytes. Default 16 KiB. */
  maxBytes?: number;
} & (
  | {
      args(input: Input): CommandArguments<NoInfer<Name>>;
      prepare?: never;
      settle?: never;
    }
  | {
      args?: never;
      // Preparation owns every RPC argument and keeps private state for settlement.
      // It authorizes before crossing the identity-provider boundary.
      prepare(input: Input, context: CommandContext): Promise<Preparation<NoInfer<Name>, State>>;
      settle(input: Input, context: CommandContext, outcome: CommandRpcResult, state: State): Promise<CommandFailure | null>;
    }
);

const NAME = /^[a-z][a-z0-9_.-]{0,79}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_BYTES = 16 * 1024;

export function defineCommand<Input, const Name extends CommandRpcName, State = unknown>(
  definition: CommandDefinition<Input, Name, State>,
): CommandDefinition<Input, Name, State> {
  if (!NAME.test(definition.name)) throw new Error(`Invalid command name: ${definition.name}`);
  if (!/^[a-z_][a-z0-9_]*$/.test(definition.rpc)) throw new Error(`Invalid rpc name: ${definition.rpc}`);
  return definition;
}

type RegisteredCommand = CommandDefinition<unknown, CommandRpcName>;
export type CommandRegistry = ReadonlyMap<string, RegisteredCommand>;

export function createCommandRegistry(definitions: readonly RegisteredCommand[] = []): CommandRegistry {
  const registry = new Map<string, RegisteredCommand>();
  for (const definition of definitions) {
    if (registry.has(definition.name)) throw new Error(`Duplicate command: ${definition.name}`);
    registry.set(definition.name, definition);
  }
  return registry;
}

export type CommandDeps = {
  currentUser: () => Promise<{ id: string } | null>;
  createClient: () => Promise<CommandRpcClient>;
  checkRateLimitStatus: (bucket: string) => Promise<"allowed" | "limited" | "unavailable">;
};

export function mapCommandError(error: RpcError): { status: number; body: Record<string, unknown>; code?: string } {
  if (error.code === "40001") {
    let snapshot: unknown = null;
    try {
      snapshot = error.details ? JSON.parse(error.details) : null;
    } catch {
      snapshot = null;
    }
    return {
      status: 409,
      code: "VERSION_CONFLICT",
      body: { error: "This changed since you loaded it. Review the current version and try again.", snapshot },
    };
  }
  if (error.code === "P0001") {
    // DETAIL may carry structured context for the UI, e.g. {"blockers": [...]} from
    // the state-machine writers. It is only forwarded when it is a JSON object.
    let detail: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = error.details ? JSON.parse(error.details) : null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) detail = parsed as Record<string, unknown>;
    } catch {
      detail = null;
    }
    return {
      status: 422,
      code: "RULE_VIOLATION",
      body: { error: error.message?.trim() || "That change is not allowed right now.", ...(detail ? { detail } : {}) },
    };
  }
  const mapped = mapRpcErrorVerbose(error, "Could not complete the request");
  return { status: mapped.status, body: mapped.body };
}

export function createCommandHandler(registry: CommandRegistry, deps: CommandDeps) {
  return async function handle(request: Request, params: { name?: string } | undefined): Promise<Response> {
    const startedAt = performance.now();
    const requestId = requestReference(request);
    const event = "kernel.command";
    const respond = (body: Record<string, unknown>, status: number, code?: string, detail?: Record<string, string>) =>
      routeJsonResponse(event, requestId, startedAt, body, status, { code, detail });

    // Sign-in comes first so an anonymous caller cannot probe which commands exist.
    const user = await deps.currentUser();
    if (!user) return respond({ error: "Unauthorized" }, 401);

    const name = params?.name ?? "";
    const command = NAME.test(name) ? registry.get(name) : undefined;
    if (!command) return respond({ error: "Unknown command" }, 404, "UNKNOWN_COMMAND");
    const detail = { command: name };

    const supplied = request.headers.get("idempotency-key")?.trim();
    if (supplied && !UUID.test(supplied)) {
      return respond({ error: "Idempotency-Key must be a UUID." }, 400, "INVALID_IDEMPOTENCY_KEY", detail);
    }
    // Without a key the server mints one, so the command still runs once per
    // request but a client retry is not deduplicated. Clients should send a key.
    const commandId = (supplied ?? randomUUID()).toLowerCase();

    const body = await readJsonBody(request, command.maxBytes ?? DEFAULT_MAX_BYTES);
    if (body.error) {
      return respond({ error: "Invalid or oversized request." }, body.error === "too_large" ? 413 : 400, body.error.toUpperCase(), detail);
    }
    const parsed = command.input(body.data);
    if (!parsed.ok) return respond({ error: parsed.error }, 400, "INVALID_INPUT", detail);

    if (command.rateLimit) {
      const status = await deps.checkRateLimitStatus(`${command.rateLimit.bucket}:${user.id}`);
      if (status !== "allowed") return rateLimitRouteResponse(event, requestId, startedAt, status);
    }

    const client = await deps.createClient();
    const context: CommandContext = { userId: user.id, commandId, client };
    let args: CommandArguments<CommandRpcName>;
    let state: unknown;
    if (command.prepare) {
      const step = await command.prepare(parsed.value, context);
      if (!step.ok) return respond(step.body, step.status, step.code, detail);
      args = step.args;
      state = step.state;
    } else {
      args = command.args(parsed.value);
    }
    let outcome: CommandRpcResult;
    try {
      outcome = await client.rpc(command.rpc, { ...args, p_command_id: commandId });
    } catch (thrown) {
      // Without a settle hook a transport fault is the framework's to raise, as before.
      if (!command.settle) throw thrown;
      outcome = { data: null, error: { code: "", message: "transport unavailable" } };
    }
    if (command.settle) {
      const override = await command.settle(parsed.value, context, outcome, state);
      if (override) return respond(override.body, override.status, override.code, detail);
    }
    const { data, error } = outcome;
    if (error) {
      const mapped = mapCommandError(error);
      return respond(mapped.body, mapped.status, mapped.code, { ...detail, pgCode: error.code ?? "unknown" });
    }
    const response = respond({ ok: true, commandId, result: data ?? null }, 200, undefined, detail);
    response.headers.set("x-command-id", commandId);
    return response;
  };
}
