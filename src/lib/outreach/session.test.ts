import { test } from "node:test";
import assert from "node:assert/strict";
import { canAccessOutreach, outreachRole } from "./access.ts";
import type { CurrentUser } from "../auth.ts";

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "bfaf4aca-2228-4938-9779-6f0a85ab9349",
    email: "member@example.test",
    name: "Synthetic Member",
    active: true,
    memberships: [
      {
        id: "mem-1",
        cycleId: "cycle-1",
        role: "BOARD",
        active: true,
        cycle: {
          id: "cycle-1",
          name: "Winter 2027",
          status: "ACTIVE",
          hash_stage: null,
          createdAt: new Date("2026-12-01T00:00:00Z"),
        },
      },
    ],
    ...overrides,
  };
}

test("canAccessOutreach grants active BOARD and OWNER members without env flags", async () => {
  const board = makeUser();
  assert.equal(canAccessOutreach(board), true);
  assert.deepEqual(await outreachRole(board), {
    id: board.id,
    name: board.name,
    role: "admin",
  });

  const owner = makeUser({
    memberships: [{ ...board.memberships[0], role: "OWNER" }],
  });
  assert.equal(canAccessOutreach(owner), true);
});

test("canAccessOutreach denies inactive users and non-board roles", async () => {
  const memberOnly = makeUser({
    memberships: [{ ...makeUser().memberships[0], role: "MEMBER" }],
  });
  assert.equal(canAccessOutreach(memberOnly), false);
  assert.equal(await outreachRole(memberOnly), null);

  const inactive = makeUser({ active: false });
  assert.equal(canAccessOutreach(inactive), false);

  const inactiveMembership = makeUser({
    memberships: [{ ...makeUser().memberships[0], active: false }],
  });
  assert.equal(canAccessOutreach(inactiveMembership), false);
  assert.equal(canAccessOutreach(null), false);
});
