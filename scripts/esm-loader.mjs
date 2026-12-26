// Registered via `node --import ./scripts/esm-loader.mjs`.
// registerHooks runs in the main thread. module.register() would start a second
// loader thread in every test process, and the suite starts about 250 of them.
import { registerHooks } from "node:module";
import { load, resolve } from "./esm-hooks.mjs";
registerHooks({ load, resolve });
