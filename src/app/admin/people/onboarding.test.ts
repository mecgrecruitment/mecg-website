import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("finished applicants are not counted as awaiting onboarding", async (t) => {
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  const { default: BoardOnboarding } = await import("./onboarding.tsx");
  const item = (applicationId: string, completedAt: string | null) => ({ applicationId, applicantName: applicationId, key: "ORIENTATION", ownerId: null, ownerName: null, completedAt, completedByName: null });
  const html = renderToStaticMarkup(createElement(BoardOnboarding, {
    cycleId: "cycle", owners: [],
    initialItems: [item("done-1", "2026-12-01"), item("done-2", "2026-12-01"), item("open", null)],
  }));
  assert.match(html, />1<\/p><p[^>]*>awaiting onboarding</);
  assert.match(html, />2<\/p><p[^>]*>completed</);
});
