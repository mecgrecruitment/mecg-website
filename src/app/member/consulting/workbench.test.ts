import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ConsultingWorkbench from "./workbench";

test("the review date defaults to the Michigan day, not the UTC day", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-24T01:00:00Z") });
  const html = renderToStaticMarkup(createElement(ConsultingWorkbench, { userId: "user", cycleId: "cycle" }));
  assert.match(html, /<input[^>]*aria-label="Review date"[^>]*value="2026-12-23"/);
});
