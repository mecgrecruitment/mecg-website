import postgres from "postgres";
import { check } from "./contract.ts";
import type { Runtime } from "./database.ts";

export function secret(name: string, min = 1) {
  const s = process.env["MECG_OUTREACH_" + name]?.trim();
  check(
    s && s.length >= min && !/^(?:replace|example|todo|placeholder|unset)\b/i.test(s),
    "Private outreach setup is incomplete.",
    503,
  );
  return s;
}
export function privateDatabase(which: "WEB" | "WORKER" | "OWNER") {
  const url = new URL(secret(which + "_DATABASE_URL"));
  check(
    ["postgres:", "postgresql:"].includes(url.protocol) &&
      !url.search &&
      !url.hash &&
      !!url.username &&
      !!url.password,
    "Use a dedicated TLS database connection.",
    503,
  );
  const ca = process.env.MECG_OUTREACH_DB_CA?.trim();
  return postgres(url.href, {
    ssl: ca ? { ca, rejectUnauthorized: true } : "require",
    max: which === "WORKER" ? 6 : which === "WEB" ? 4 : 2,
    idle_timeout: 20,
    connect_timeout: 8,
    prepare: false,
    onnotice: () => {},
    connection: { application_name: "mecg_outreach_" + which.toLowerCase(), statement_timeout: 30000 },
  });
}
export function runtimeFor(which: "WEB" | "WORKER" | "OWNER"): Runtime {
  const mode = secret("MODE");
  check(["test", "live"].includes(mode), "Set the private instance mode.", 503);
  const binding = process.env.MECG_OUTREACH_MANIFEST_DIGEST ?? "";
  return {
    sql: privateDatabase(which),
    key: secret("FINGERPRINT_KEY", 32),
    now: () => new Date(),
    test: mode === "test",
    binding: /^[a-f0-9]{64}$/.test(binding) ? binding : null,
    connected: process.env.MECG_OUTREACH_CONNECTED === "true",
  };
}
