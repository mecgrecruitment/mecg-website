// The page's handlers with stand-in hooks, synthetic companies and no network.
import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import * as React from "react";

let slots: unknown[] = [];
let cursor = 0;
const effects: (() => void)[] = [];
function slot<T>(make: () => T): [T, number] {
  const at = cursor++;
  if (!(at in slots)) slots[at] = make();
  return [slots[at] as T, at];
}
const same = (a: unknown[] | undefined, b: unknown[]) => !!a && b.every((d, i) => d === a[i]);
const hooks = {
  useState(initial: unknown) {
    const [value, at] = slot(() => initial);
    return [value, (next: unknown) => (slots[at] = typeof next === "function" ? next(slots[at]) : next)];
  },
  useRef: (initial: unknown) => slot(() => ({ current: initial }))[0],
  useCallback(fn: unknown, deps: unknown[]) {
    const [memo] = slot(() => ({ fn, deps }));
    if (!same(memo.deps, deps)) Object.assign(memo, { fn, deps });
    return memo.fn;
  },
  useEffect(run: () => void, deps: unknown[]) {
    const [seen] = slot(() => ({ deps: undefined as unknown[] | undefined }));
    if (!same(seen.deps, deps)) effects.push(run);
    seen.deps = deps;
  },
};
mock.module("react", { defaultExport: { ...React, ...hooks }, namedExports: { ...React, ...hooks } });
const { default: Workspace } = await import("./outreach-workspace.tsx");

type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown }; key: string | null };
function find(node: unknown, match: (n: Node) => boolean): Node[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, match));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const el = node as Node;
  return [...(match(el) ? [el] : []), ...find(el.props.children, match)];
}
const text = (node: unknown): string =>
  Array.isArray(node)
    ? node.map(text).join("")
    : node && typeof node === "object"
      ? text((node as Node).props.children)
      : String(node ?? "");

const company = (id: string, stage = "Review") => ({
  id,
  name: "Synthetic " + id,
  domain: id + ".example.test",
  stage,
  version: 1,
  reason: "",
  service: null,
  personalLine: "",
  projectIdea: "",
  caseIds: [],
  sources: [],
  contact: null,
  emails: [],
  hand: null,
  warnings: [],
});
const list = (ids: string[]) => ({
  items: ids.map((id) => company(id)),
  counts: { review: ids.length, reviewDrafted: 0, cut: 0, total: ids.length },
  totalMatching: ids.length,
  senders: [],
  sender: "all",
  sendCounts: null,
});

let calls: { url: string; answer: (body: unknown) => void }[] = [];
globalThis.fetch = ((url: string) =>
  new Promise((resolve) =>
    calls.push({ url, answer: (body) => resolve(Response.json(body)) }),
  )) as typeof fetch;
// Several turns: reading the reply body takes more than one.
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

let tree: unknown;
let props: unknown;
function render() {
  cursor = 0;
  tree = Workspace(props as never);
  effects.splice(0).forEach((run) => run());
}
function mount(ids: string[], open = company(ids[0])) {
  props = { initialList: list(ids), initialCompany: open };
  render();
}
const button = (label: string) => find(tree, (n) => n.type === "button" && text(n).startsWith(label))[0];
const click = (node: Node) => {
  (node.props.onClick as () => void)();
  render();
};
const heading = () => text(find(tree, (n) => n.type === "h2")[0]);
beforeEach(() => {
  slots = [];
  calls = [];
});

test("a slow earlier company reply does not replace the newer one", async () => {
  mount(["a", "b", "c"]);
  click(button("Synthetic b"));
  click(button("Synthetic c"));
  calls[1].answer({ company: company("c") });
  await settle();
  calls[0].answer({ company: company("b") });
  await settle();
  render();
  assert.equal(heading(), "Synthetic c");
});

test("a slow earlier list reply does not replace the newer one", async () => {
  mount(["a"]);
  const filter = () => find(tree, (n) => n.props["aria-label"] === "Filter by service")[0];
  for (const value of ["data", "product"]) {
    (filter().props.onChange as (e: unknown) => void)({ target: { value } });
    render();
  }
  calls[1].answer(list(["newer"]));
  await settle();
  calls[0].answer(list(["older"]));
  await settle();
  render();
  assert.ok(button("Synthetic newer"));
  assert.equal(button("Synthetic older"), undefined);
});

test("cutting the last row on screen loads the ones that remain", async () => {
  mount(["a"]);
  click(button("Cut"));
  click(button("Confirm Cut"));
  calls[0].answer({ company: company("a", "Cut"), counts: list([]).counts });
  await settle();
  assert.match(calls[1]?.url ?? "", /view=review/);
});

test("a stage that cannot be picked is still the one shown", () => {
  mount(["a"], company("a", "Approved"));
  click(button("All companies"));
  const select = find(tree, (n) => n.props["aria-label"] === "Change stage")[0];
  const shown = find(select, (n) => n.type === "option" && n.props.value === "Approved");
  assert.equal(shown[0]?.props.disabled, true);
});
