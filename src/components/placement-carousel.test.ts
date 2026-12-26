import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("a keyboard user can focus a logo belt to pause it", () => {
  assert.match(source("./placement-carousel.tsx"), /className=\{styles\.belt\} tabIndex=\{0\}/);
  assert.match(source("./placement-carousel.module.css"), /\.belt:focus-visible \.run \{\s*animation-play-state: paused;/);
});
