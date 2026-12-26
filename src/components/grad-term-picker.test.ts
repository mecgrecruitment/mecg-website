import assert from "node:assert/strict";
import test from "node:test";
import type { ComponentType, ReactElement } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";


type PickerProps = Parameters<typeof import("./grad-term-picker.js")["default"]>[0];

async function render(value: string) {
  const specifier = "./grad-term-picker.tsx";
  const { default: Picker } = await import(specifier) as { default: ComponentType<PickerProps> };
  return renderToStaticMarkup(createElement(Picker, { id: "gradTerm", name: "gradTerm", value, onChange() {}, baseYear: 2026, legend: "Expected graduation" }) as ReactElement);
}

const selected = (markup: string) => [...markup.matchAll(/<option value="([^"]*)" selected="">/g)].map((match) => match[1]);

test("a structured value selects its term and year", async () => {
  const markup = await render("Fall 2027");
  assert.deepEqual(selected(markup), ["Fall", "2027"]);
  assert.match(markup, /<input type="hidden" name="gradTerm" value="Fall 2027"\/>/);
});

test("free text saved before the picker stays visible as entered", async () => {
  const markup = await render("May 2028");
  assert.match(markup, />May 2028 \(as entered\)</);
  assert.deepEqual(selected(markup), ["__as_entered__", ""]);
  assert.match(markup, /value="May 2028"\/>/);
});

test("the two selects sit under one labelled group", async () => {
  const markup = await render("");
  assert.match(markup, /<fieldset[^>]*><legend>Expected graduation<\/legend>/);
  assert.match(markup, /Graduation term/);
  assert.match(markup, /Graduation year/);
  assert.doesNotMatch(markup, /as entered/);
});

test("the partial-pick hint is a polite live region the selects point at", async () => {
  const markup = await render("Fall 2027");
  assert.match(markup, /<p id="gradTerm-hint" aria-live="polite"[^>]*><\/p>/);
  assert.match(markup, /aria-describedby="gradTerm-hint"/);
});
