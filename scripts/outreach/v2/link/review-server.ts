// Local private review server populated with REAL drafts from outreach-link.db.
// Runs against an isolated local Postgres 17 socket container; no email leaves
// this machine and no live Apollo or external network call is made.
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { actors, demoNow } from "../demo-data.ts";
import { fixture } from "../synthetic.ts";
import { withActor } from "../../../../src/lib/outreach/database.ts";
import { mutate, readCompany, readWorkspace } from "../../../../src/lib/outreach/workspace.ts";
import { bridgeLink } from "./bridge.ts";
import { openStore } from "./store.ts";

const dataDir = process.env.MECG_LINK_DATA!;
const auditPath = process.env.MECG_LINK_AUDIT!;
const uiDir = process.env.DEMO_UI!;

const f = await fixture();
await f.reset();
f.setNow(demoNow);

const store = openStore(dataDir, auditPath);
const report = await bridgeLink(f.agentEnv, store, true);
store.db.close();
console.log("Bridged real outreach drafts into local review DB:", JSON.stringify(report));

const env = f.env;
const asset = (k: string) => readFileSync(join(uiDir, k));
const home = asset("index.html");
const js = asset("app.js");
const key = randomBytes(24).toString("hex");
const session = randomBytes(24).toString("hex");
const cookie = "review_" + randomBytes(6).toString("hex") + "=" + session;

let base = "";
let entered = false;

const server = http.createServer(async (req, res) => {
  const send = (payload: unknown, type = "application/json", status = 200) => {
    const body = type === "application/json" ? JSON.stringify(payload) : (payload as Buffer | string);
    const zip =
      type !== "application/pdf" &&
      /gzip/.test(req.headers["accept-encoding"] ?? "") &&
      body.length > 1024;
    res.writeHead(status, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      ...(zip ? { "Content-Encoding": "gzip" } : {}),
    });
    res.end(zip ? gzipSync(body) : body);
  };
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src data: 'self'; font-src data:; connect-src 'self'; frame-src 'self' blob:; object-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'",
  );
  try {
    if (!base || req.headers.host !== base.slice(7))
      return send({ error: "Invalid host." }, undefined, 403);
    const url = new URL(req.url ?? "/", base);
    if (url.origin !== base) return send({ error: "Invalid location." }, undefined, 403);
    if (req.method === "GET" && url.pathname === "/" && url.searchParams.get("open") === key && !entered) {
      entered = true;
      res.setHeader("Set-Cookie", cookie + "; Path=/; SameSite=Strict; HttpOnly");
      res.writeHead(303, { Location: "/", "Cache-Control": "no-store" });
      res.end();
      return;
    }
    if (!req.headers.cookie?.split(/;\s*/).includes(cookie))
      return send(
        "Open the one-time link printed by the review server. This is a private local review instance.",
        "text/plain",
        403,
      );
    const role = (url.searchParams.get("role") || "approver") as keyof typeof actors;
    if (!Object.hasOwn(actors, role)) return send({ error: "Unknown role." }, undefined, 403);
    const actor = actors[role];
    if (req.method === "GET") {
      if (url.pathname === "/") return send(home, "text/html; charset=utf-8");
      if (url.pathname === "/app.js") return send(js, "text/javascript");
      if (url.pathname === "/favicon.ico") return send("", "text/plain", 204);
      if (url.pathname === "/file" && url.searchParams.get("kind") === "packet") {
        const id = url.searchParams.get("id");
        const packet = await withActor(env, actor, false, async ({ db }) => {
          const [pdf] = await db`select mecg_outreach.packet_bytes(id) as pdf,digest from packets_sent where id=${id}`;
          return pdf;
        });
        if (packet && createHash("sha256").update(packet.pdf).digest("hex") === packet.digest)
          return send(packet.pdf, "application/pdf");
      }
      return send({ error: "Not found." }, undefined, 404);
    }
    if (req.method !== "POST" || req.headers.origin !== base || req.headers["x-fixture"] !== "yes")
      return send({ error: "Request refused." }, undefined, 403);
    if (url.pathname !== "/data" || !req.headers["content-type"]?.startsWith("application/json"))
      return send({ error: "Unsupported request." }, undefined, 403);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 2097152) return send({ error: "Request too large." }, undefined, 413);
      chunks.push(chunk as Buffer);
    }
    const q = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (q.op === "workspace") return send(await readWorkspace(env, actor));
    if (q.op === "company") return send(await readCompany(env, actor, q.id));
    return send(await mutate(env, actor, q));
  } catch (e: unknown) {
    const err = e as { status?: number; message?: string };
    return send(
      { error: err.status ? err.message : "Request failed." },
      undefined,
      err.status ?? 422,
    );
  }
});

server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  base = "http://127.0.0.1:" + port;
  console.log("REVIEW_URL=" + base + "/?open=" + key);
});

let closing = false;
async function quit() {
  if (closing) return;
  closing = true;
  server.close();
  server.closeAllConnections();
  await f.close();
  process.exit(0);
}
process.on("SIGTERM", quit);
process.on("SIGINT", quit);
