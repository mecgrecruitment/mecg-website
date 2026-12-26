import test from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import type { ProjectDelivery } from "@/lib/engagement/model";

const project: ProjectDelivery = {
  projectId: "p1", title: "Pilot", clientLabel: "", semester: "", status: "ACTIVE", closedAt: null,
  leadId: null, leadName: null, leadStaffed: false, health: null, healthNote: "", healthSetAt: null, healthSetByName: null,
  lastContactOn: "", lastContactNote: "", milestones: [], risks: [], revision: 1, updatedAt: null, isLead: false, staff: [],
};

type Node = ReactElement<Record<string, unknown>>;
function find(node: ReactNode, name: string): Node | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, name)).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const element = node as Node;
  if (typeof element.type === "function" && element.type.name === name) return element;
  return find(element.props.children as ReactNode, name);
}

test("a lead change keeps the delivery form, and a save message outlives the form's remount", async (t) => {
  // Hook state kept by call order, so calling a component again is a re-render.
  const slots: unknown[] = [];
  let next = 0;
  const useState = (initial: unknown) => {
    const at = next++;
    if (!(at in slots)) slots[at] = initial;
    return [slots[at], (value: unknown) => { slots[at] = value; }];
  };
  const hooks = { ...React, useState, useRef: (initial: unknown) => useState({ current: initial })[0], useId: () => "id" };
  t.mock.module("react", { defaultExport: hooks, namedExports: hooks });
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  t.mock.module("@/lib/client-fetch", { namedExports: { authorizedFetch: fetch, fetchJsonWithTimeout: async () => ({ response: { ok: true }, body: { ok: true } }) } });
  const { default: EngagementTracker } = await import("./engagement-tracker.tsx");
  const tree = EngagementTracker({ tracker: { canManage: true, projects: [project] }, now: "2026-11-20T00:00:00Z", today: "2026-11-20" });
  const card = find(tree, "ProjectCard")!;
  const render = (value: ProjectDelivery) => {
    next = 0;
    return find((card.type as (props: unknown) => ReactNode)({ ...card.props, project: value }), "DeliveryForm")!;
  };

  const first = render(project);
  const leadChanged = { ...project, revision: 2, leadId: "u1", leadName: "Dana", leadStaffed: true };
  assert.equal(render(leadChanged).key, first.key, "unsaved delivery edits survive a lead change");

  const saver = first.props.saver as { save: (payload: object, success: string) => Promise<void> };
  await saver.save({}, "Delivery saved.");
  const saved = render({ ...project, revision: 2, status: "FINAL" });
  assert.notEqual(saved.key, first.key, "new delivery values remount the form");
  assert.match(JSON.stringify((saved.props.saver as { notice: unknown }).notice), /Delivery saved\./);
});
