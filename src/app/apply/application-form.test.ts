import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import type { ComponentType, ReactElement } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";


type FormProps = Parameters<typeof import("./application-form.js")["default"]>[0];
const BASE: FormProps = {
  initialName: "Ada",
  email: "ada@umich.edu",
  userId: "u1",
  cycleOpen: false,
  preOpenLabel: null,
  cycleId: null,
  cycleName: "Fall 2026",
  questions: [],
  initialDraft: null,
  gradBaseYear: 2026,
};

async function renderForm(t: TestContext, props: Partial<FormProps>, caseName: string) {
  // useRouter throws outside the app router provider; nothing under test calls it.
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ replace() {}, refresh() {} }) } });
  // A variable specifier keeps the cache-busting query out of tsc's resolver.
  const specifier = `./application-form.tsx?case=${caseName}`;
  const { default: ApplicationForm } = await import(specifier) as { default: ComponentType<FormProps> };
  return renderToStaticMarkup(createElement(ApplicationForm, { ...BASE, ...props }) as ReactElement);
}

// Before 20:00 the applicant already sees an amber "Applications open at ..." badge and a live
// countdown. The form used to print a red "Applications are currently closed." panel directly
// under both of them.
test("before the open time the form matches the badge instead of saying closed", async (t) => {
  const markup = await renderForm(t, { preOpenLabel: "Applications open at 8:00 PM" }, "pre-open");
  assert.doesNotMatch(markup, /currently closed/);
  assert.match(markup, /Applications open at 8:00 PM/);
});

test("after the deadline the form still says applications are closed", async (t) => {
  const markup = await renderForm(t, { preOpenLabel: null }, "closed");
  assert.match(markup, /Applications are currently closed/);
});

test("submission does not wait for autosave and reconciles an ambiguous response", () => {
  const source = readFileSync(new URL("./application-form.tsx", import.meta.url), "utf8");
  const submit = /async function submit\(\) \{([\s\S]*?)\n  \}\n\n  function resolveConflict/.exec(source)?.[1];
  assert.ok(submit, "submit() not found in application-form.tsx");
  assert.doesNotMatch(submit, /saveQueue|await saveDraft/);
  assert.match(submit, /reconcileSubmittedApplication\(\{ cycleId \}\)/);
  assert.match(submit, /\[500, 502, 503, 504\]\.includes\(response\.status\)/);
});

