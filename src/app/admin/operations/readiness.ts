export const configurationLabels = {
  publicSupabase: "Supabase connection settings",
  serviceRole: "Server administration key",
  clerk: "Clerk sign-in and webhooks",
  resend: "Recruitment email",
  contactRecipient: "Contact recipient",
  cronSecret: "Scheduled jobs",
};

export const configurationKeys = Object.keys(configurationLabels) as (keyof typeof configurationLabels)[];

export type Readiness = {
  requestId: string;
  ready: boolean;
  checkedAt: string;
  database: { ok: boolean; latencyMs: number };
  configuration: Record<keyof typeof configurationLabels, boolean>;
};

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseReadiness(value: unknown, status: number): Readiness | null {
  if (!object(value) || !object(value.database) || !object(value.configuration)
    || typeof value.requestId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.requestId)
    || typeof value.checkedAt !== "string" || !Number.isFinite(Date.parse(value.checkedAt))
    || typeof value.database.ok !== "boolean" || typeof value.database.latencyMs !== "number"
    || !Number.isSafeInteger(value.database.latencyMs) || value.database.latencyMs < 0) return null;
  const config = value.configuration;
  if (!configurationKeys.every((key) => typeof config[key] === "boolean")) return null;
  const ready = value.database.ok && configurationKeys.every((key) => config[key]);
  if (ready !== value.ready || status !== (ready ? 200 : 503)) return null;
  return value as Readiness;
}
