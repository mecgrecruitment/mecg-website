import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import type { GroupCaseRoster } from "@/lib/group-case-roster";

// Just enough of React to run the roster once per render without a DOM.
function fakeHooks() {
  const slots: unknown[] = [];
  let effects: (() => unknown)[] = [];
  let index = 0;
  const slot = <T>(make: () => T) => {
    const at = index++;
    if (!(at in slots)) slots[at] = make();
    return [slots[at] as T, at] as const;
  };
  return {
    hooks: {
      useState(initial: unknown) {
        const [value, at] = slot(() => typeof initial === "function" ? (initial as () => unknown)() : initial);
        return [value, (next: unknown) => { slots[at] = typeof next === "function" ? (next as (current: unknown) => unknown)(slots[at]) : next; }];
      },
      useRef: (initial: unknown) => slot(() => ({ current: initial }))[0],
      useMemo: (make: () => unknown) => make(),
      useEffect: (effect: () => unknown) => { effects.push(effect); },
    },
    render<T>(component: () => T) {
      index = 0;
      effects = [];
      return { tree: component(), runEffects: () => effects.forEach((effect) => effect()) };
    },
  };
}

type Props = { children?: unknown; id?: string; onClick?: () => void; onChange?: (event: unknown) => void; [key: string]: unknown };
function elements(node: unknown): Props[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement<Props>(node)) return [];
  return [node.props, ...elements(node.props.children)];
}

test("a note still waiting on its debounce is sent with keepalive when the page unloads", async (t) => {
  const fake = fakeHooks();
  t.mock.module("react", { namedExports: { ...React, ...fake.hooks } });
  const listeners = new Map<string, (event: unknown) => void>();
  const sent: RequestInit[] = [];
  const window = {
    addEventListener: (type: string, listener: (event: unknown) => void) => { listeners.set(type, listener); },
    removeEventListener() {}, matchMedia: () => ({ matches: true }), setTimeout: () => 1, clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {} },
  };
  Object.assign(globalThis, { window });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => { sent.push(init); return Response.json({}, { status: 400 }); });
  const { default: Roster } = await import("./group-case-roster");
  const applicant = { applicationId: "app-1", name: "Synthetic Applicant", scores: {}, note: "", savedAt: null, revision: null, quality: null };
  const initial = { roundId: "round", roundName: "Group Case", roundStatus: "ACTIVE", canSeeSpeedDating: false, criteria: [{ id: "c1", name: "Analysis" }], progress: { scored: 0, total: 1 }, groups: [{ groupId: null, groupName: "All", applicants: [applicant] }] } as unknown as GroupCaseRoster;
  const render = () => fake.render(() => Roster({ initial, tableKey: "table" } as Parameters<typeof Roster>[0]));

  const first = render();
  first.runEffects();
  elements(first.tree).find((props) => props.id === "group-case-toggle-app-1")!.onClick!();
  elements(render().tree).find((props) => props.id === "group-case-note-app-1")!.onChange!({ target: { value: "Led the split", style: {} }, currentTarget: { value: "Led the split", style: {}, scrollHeight: 0 } });
  assert.equal(sent.length, 0);
  listeners.get("pagehide")!({});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].keepalive, true);
});
