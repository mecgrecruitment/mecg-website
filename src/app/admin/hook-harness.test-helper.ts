import { createRequire } from "node:module";
import type { TestContext } from "node:test";
import type { ReactElement, ReactNode } from "react";

// Calls a client component as a function with state kept between calls, so a
// test can fire its handlers without a DOM. Mock before importing the component.
export function hookHarness(t: TestContext) {
  const slots: unknown[] = [];
  let index = 0;
  t.mock.module("react", { namedExports: {
    ...createRequire(import.meta.url)("react"),
    useState(initial: unknown) {
      const slot = index++;
      if (!(slot in slots)) slots[slot] = typeof initial === "function" ? (initial as () => unknown)() : initial;
      return [slots[slot], (next: unknown) => { slots[slot] = typeof next === "function" ? (next as (value: unknown) => unknown)(slots[slot]) : next; }];
    },
    useMemo: (compute: () => unknown) => compute(),
  } });
  return <T>(component: () => T): T => { index = 0; return component(); };
}

type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- tests read arbitrary element props

export function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as ReactElement<Props>;
  return [element, ...elements(element.props.children)];
}

export function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return node && typeof node === "object" && "props" in node ? text((node as ReactElement<Props>).props.children) : "";
}
