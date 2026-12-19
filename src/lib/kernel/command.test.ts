import assert from "node:assert/strict";
import test from "node:test";
import {
  createCommandHandler,
  createCommandRegistry,
  defineCommand,
  mapCommandError,
  type CommandDeps,
  type Validator,
} from "./command.ts";

const KEY = "11111111-1111-4111-8111-111111111111";

const nameInput: Validator<{ id: string; version: number }> = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Invalid input." };
  const { id, version } = input as Record<string, unknown>;
  if (typeof id !== "string" || typeof version !== "number") return { ok: false, error: "id and version are required." };
  return { ok: true, value: { id, version } };
};

const registry = createCommandRegistry([
  defineCommand({
    name: "test.touch",
    input: nameInput,
    rpc: "cmd_budget_submit",
    args: (input) => ({ p_request_id: input.id, p_expected_revision: input.version, p_payload: {} }),
    rateLimit: { bucket: "cmd-test" },
  }),
]);

// Regression checks for the compiler. Invalid definitions are never executed.
if (false) {
  defineCommand({
    name: "test.bad_parameters", input: nameInput, rpc: "cmd_budget_submit",
    // @ts-expect-error A budget command requires its revision, request and payload.
    args: ({ id }) => ({ p_job_id: id }),
  });
  defineCommand({
    name: "test.bad_type", input: nameInput, rpc: "cmd_job_retry",
    // @ts-expect-error The job id is a string.
    args: ({ version }) => ({ p_job_id: version }),
  });
  defineCommand({
    name: "test.bad_id", input: nameInput, rpc: "cmd_job_retry",
    // @ts-expect-error Only the handler supplies the command id.
    args: ({ id }) => ({ p_job_id: id, p_command_id: id }),
  });
  defineCommand({
    name: "test.bad_preparer", input: nameInput, rpc: "cmd_membership_grant",
    // @ts-expect-error Preparation must supply the cycle and role as well as the linked user.
    prepare: async ({ id }) => ({ ok: true, args: { p_user_id: id }, state: id }),
    settle: async () => null,
  });
}

type Call = { fn: string; args: Record<string, unknown> };
function setup(overrides: Partial<CommandDeps> & { rpc?: (fn: string, args: Record<string, unknown>) => { data: unknown; error: { code?: string; message?: string; details?: string | null } | null } } = {}) {
  const calls: Call[] = [];
  const limits: string[] = [];
  const deps: CommandDeps = {
    currentUser: async () => ({ id: "user-1" }),
    createClient: async () => ({
      rpc: (fn, args) => {
        calls.push({ fn, args });
        return Promise.resolve(overrides.rpc ? overrides.rpc(fn, args) : { data: { done: true }, error: null });
      },
    }),
    checkRateLimitStatus: async (bucket) => {
      limits.push(bucket);
      return "allowed";
    },
    ...overrides,
  };
  return { handle: createCommandHandler(registry, deps), calls, limits };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/cmd/test.touch", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("defineCommand rejects malformed names and rpc identifiers", () => {
  assert.throws(() => defineCommand({ name: "Bad Name", input: nameInput, rpc: "cmd_job_retry", args: ({ id }) => ({ p_job_id: id }) }));
  assert.throws(() => defineCommand({
    name: "ok.name", input: nameInput,
    // @ts-expect-error An untyped caller cannot bypass validation either.
    rpc: "cmd_x; drop",
    args: ({ id }) => ({ p_job_id: id }),
  }));
  assert.throws(() => createCommandRegistry([registry.get("test.touch")!, registry.get("test.touch")!]), /Duplicate/);
});

test("signed-out callers get 401 before the command name is checked", async () => {
  const { handle, calls } = setup({ currentUser: async () => null });
  assert.equal((await handle(post({}), { name: "does.not.exist" })).status, 401);
  assert.equal(calls.length, 0);
});

test("unknown or malformed command names are 404", async () => {
  const { handle, calls } = setup();
  for (const name of ["nope", "../etc", "", undefined]) {
    assert.equal((await handle(post({}), { name })).status, 404, String(name));
  }
  assert.equal(calls.length, 0);
});

test("a valid command passes the idempotency key as p_command_id and returns the result", async () => {
  const { handle, calls, limits } = setup();
  const res = await handle(post({ id: "a", version: 3 }, { "idempotency-key": KEY }), { name: "test.touch" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, commandId: KEY, result: { done: true } });
  assert.equal(res.headers.get("x-command-id"), KEY);
  assert.deepEqual(calls, [{ fn: "cmd_budget_submit", args: { p_command_id: KEY, p_request_id: "a", p_expected_revision: 3, p_payload: {} } }]);
  assert.deepEqual(limits, ["cmd-test:user-1"]);
});

test("without an Idempotency-Key the server mints a UUID", async () => {
  const { handle, calls } = setup();
  const res = await handle(post({ id: "a", version: 1 }), { name: "test.touch" });
  assert.equal(res.status, 200);
  assert.match(String(calls[0]!.args.p_command_id), /^[0-9a-f-]{36}$/);
});

test("invalid keys, bodies and inputs are refused before the database", async () => {
  const { handle, calls } = setup();
  assert.equal((await handle(post({ id: "a", version: 1 }, { "idempotency-key": "not-a-uuid" }), { name: "test.touch" })).status, 400);
  assert.equal((await handle(post("{nope"), { name: "test.touch" })).status, 400);
  assert.equal((await handle(post({ id: "a" }), { name: "test.touch" })).status, 400);
  assert.equal((await handle(post({ id: "a".repeat(20_000), version: 1 }), { name: "test.touch" })).status, 413);
  assert.equal(calls.length, 0);
});

test("a limited or unavailable rate limiter stops the command", async () => {
  for (const [status, expected] of [["limited", 429], ["unavailable", 503]] as const) {
    const { handle, calls } = setup({ checkRateLimitStatus: async () => status });
    assert.equal((await handle(post({ id: "a", version: 1 }), { name: "test.touch" })).status, expected);
    assert.equal(calls.length, 0);
  }
});

test("Postgres errors map to 403, 409 with snapshot, 422 and 400", async () => {
  const cases: Array<[Record<string, string>, number]> = [
    [{ code: "42501", message: "forbidden" }, 403],
    [{ code: "40001", message: "version conflict", details: '{"version":4,"status":"APPROVED"}' }, 409],
    [{ code: "P0001", message: "Request is already paid." }, 422],
    [{ code: "22023", message: "bad input" }, 400],
    [{ code: "XX000", message: "internal detail" }, 500],
  ];
  for (const [error, status] of cases) {
    const { handle } = setup({ rpc: () => ({ data: null, error }) });
    const res = await handle(post({ id: "a", version: 1 }), { name: "test.touch" });
    assert.equal(res.status, status, error.code);
    const body = (await res.json()) as Record<string, unknown>;
    if (status === 409) assert.deepEqual(body.snapshot, { version: 4, status: "APPROVED" });
    if (status === 422) assert.equal(body.error, "Request is already paid.");
    if (status === 500) assert.doesNotMatch(JSON.stringify(body), /internal detail/);
  }
});

test("a version conflict with unreadable details still returns 409 and a null snapshot", () => {
  const mapped = mapCommandError({ code: "40001", details: "not json" });
  assert.equal(mapped.status, 409);
  assert.equal(mapped.body.snapshot, null);
});

test("a rule violation forwards a JSON object DETAIL and ignores anything else", () => {
  const blockers = [{ code: "NO_APPLICANTS" }];
  const withDetail = mapCommandError({ code: "P0001", message: "Cannot close.", details: JSON.stringify({ blockers, canOverride: true }) });
  assert.equal(withDetail.status, 422);
  assert.deepEqual(withDetail.body.detail, { blockers, canOverride: true });
  for (const details of ["not json", "[1,2]", "null", null, undefined]) {
    const mapped = mapCommandError({ code: "P0001", message: "Nope.", details });
    assert.equal(mapped.status, 422);
    assert.equal("detail" in mapped.body, false, String(details));
  }
});
