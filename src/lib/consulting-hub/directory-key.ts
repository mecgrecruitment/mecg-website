import { hkdfSync } from "node:crypto";
import { parseHubKey } from "./format.ts";

// Production already has the board hub secret. Derive an independent file key.
// A preview must supply its own isolated secret and matching snapshot.
export function directoryKey(value: string | undefined) {
  const root = parseHubKey(value);
  return root ? Buffer.from(hkdfSync("sha256", root, Buffer.alloc(0), "mecg-board-research-v1", 32)) : null;
}
