import assert from "node:assert/strict";
import test from "node:test";
import { elements, hookHarness, text } from "../../hook-harness.test-helper";

test("editing the paste keeps created rows created and kind choices on their own row", async (t) => {
  const posted: Array<{ name: string; kind: string }> = [];
  const run = hookHarness(t);
  t.mock.module("next/navigation", { namedExports: { useRouter: () => ({ refresh() {} }) } });
  t.mock.module("@/lib/run-action", { namedExports: { runAction: async (_url: string, payload: { name: string; kind: string }) => {
    posted.push(payload);
    return payload.name === "Broken" ? { ok: false, error: "Nope" } : { ok: true, body: { id: payload.name } };
  } } });
  const { default: BulkImport } = await import("./bulk-import");
  const view = () => elements(run(() => BulkImport({ cycleId: "cycle", defaultYear: 2027 })));
  const paste = (rows: string) => view().find((el) => el.type === "textarea")!.props.onChange({ target: { value: rows } });
  const press = () => view().find((el) => el.type === "button" && /Create/.test(text(el)))!.props.onClick();
  const pickKind = (name: string, value: string) => view().find((el) => el.props["aria-label"] === `Kind for ${name}`)!.props.onChange({ target: { value } });

  paste("Jan 13\tFirst\t4-7 PM\tUnion\nJan 20\tBroken\t7-9 PM\tHall");
  pickKind("Broken", "MIXER");
  await press();
  // A new row goes on top, so every old row moves down a line.
  paste("Jan 12\tAdded\t4-7 PM\tUnion\nJan 13\tFirst\t4-7 PM\tUnion\nJan 20\tFixed\t7-9 PM\tHall");
  posted.length = 0;
  await press();

  assert.deepEqual(posted.map(({ name, kind }) => [name, kind]), [["Added", "GENERAL"], ["Fixed", "GENERAL"]]);
});
