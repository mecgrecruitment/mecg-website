import { directoryKey } from "../../src/lib/consulting-hub/directory-key.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import {
  encryptHub,
  decryptHub,
  packHub,
} from "../../src/lib/consulting-hub/format.ts";
const data = readFileSync(process.argv[2]);
const key = directoryKey(readFileSync(process.argv[3], "utf8"));
if (!key || !JSON.parse(data).rows.length)
  throw Error("Missing research inputs");
const body = gzipSync(data, { level: 9 });
const packed = packHub(
  {
    title: "Research",
    version: 1,
    generatedAt: new Date().toISOString(),
    sections: [],
    docs: [],
    files: [{ name: "research", id: "snapshot" }],
    overviewHtml: "",
  },
  [body],
);
const encrypted = encryptHub(packed, key);
if (!decryptHub(encrypted, key).blob.equals(body))
  throw Error("Research round trip failed");
writeFileSync("content/research.enc", encrypted);
console.log("Encoded bytes", body.toString("base64").length);
