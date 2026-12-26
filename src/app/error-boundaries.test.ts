import assert from "node:assert/strict";
import test from "node:test";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Next's reset() re-renders without re-fetching; only retry() reloads a failed server render.
type Props = { children?: ReactNode; onClick?: () => void; retry?: () => void };

function tryAgain(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) return node.map(tryAgain).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const { props } = node as ReactElement<Props>;
  return props.retry ?? props.onClick ?? tryAgain(props.children);
}

for (const file of ["./admin/error.tsx", "./admin/people/error.tsx", "./member/error.tsx", "./applicant/error.tsx", "./global-error.tsx"]) {
  test(`${file} retries with a re-fetch`, async (t) => {
    t.mock.module(new URL("./fonts/display.ts", import.meta.url).href, { namedExports: { body: { variable: "" }, display: { variable: "" } } });
    const { default: Boundary } = await import(file);
    let tree: ReactNode;
    let retried = 0;
    renderToStaticMarkup(createElement(function Probe() {
      tree = Boundary({ error: new Error("synthetic"), retry: () => { retried += 1; }, reset: () => assert.fail("reset used") });
      return null;
    }));
    tryAgain(tree)?.();
    assert.equal(retried, 1);
  });
}
