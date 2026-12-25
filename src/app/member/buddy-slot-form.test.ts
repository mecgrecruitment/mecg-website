import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("the server renders published slots in club time, whatever its own zone", async (t) => {
  const zone = process.env.TZ;
  process.env.TZ = "UTC";
  t.after(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  const { default: BuddySlotForm } = await import("./buddy-slot-form");
  const html = renderToStaticMarkup(createElement(BuddySlotForm, {
    cycleId: "cycle",
    slots: [{ id: "slot", startsAt: "2026-09-02T00:00:00Z", endsAt: "2026-09-02T00:20:00Z" }],
  }));
  assert.match(html, /Sep 1, 8:00\sPM EDT to 8:20\sPM/);
});
