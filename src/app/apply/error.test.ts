import assert from "node:assert/strict";
import test from "node:test";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

function findButton(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) return node.map(findButton).find(Boolean);
  if (!isValidElement<{ onClick?: () => void; children?: ReactNode }>(node)) return undefined;
  if (node.type === "button") return node.props.onClick;
  return findButton(node.props.children);
}

test("Try again on the apply error panel refetches", async (t) => {
  t.mock.module("@/components/logout-button", { defaultExport: () => null });
  const specifier = "./error.tsx?case=retry";
  const { default: ApplyError } = await import(specifier) as typeof import("./error");
  let retried = 0;
  let click: (() => void) | undefined;
  function Capture() {
    const panel = ApplyError({ error: new Error("synthetic"), retry: () => { retried += 1; } });
    click = findButton(panel);
    return panel;
  }
  renderToStaticMarkup(createElement(Capture));
  click?.();
  assert.equal(retried, 1);
});
