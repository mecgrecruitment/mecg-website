// Wilson score interval for an observed proportion. The range reflects sample
// size only. Selection effects and gaps in the source data remain possible.
export function rate(count: number, total: number) {
  if (total === 0) return null;
  const z = 1.959963984540054;
  const p = count / total;
  const center = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
  const scale = 1 + (z * z) / total;
  return {
    count,
    total,
    fraction: p,
    low: Math.max(0, (center - spread) / scale),
    high: Math.min(1, (center + spread) / scale),
  };
}

// A common 28-day window covers the W27 holiday pause and all three steps.
// Count distinct first-contacted companies, even if delivery subsequently
// failed. Do not substitute the import time for a missing provider timestamp.
export const responseDays = 28;
export type WindowStatus = "pending" | "unconfirmed" | "reply" | "none";
export function responseWindow(
  sent: Date | null,
  reply: Date | null,
  incomplete: boolean,
  latestPull: Date | null,
  now: Date,
): WindowStatus {
  if (!sent || incomplete || (reply && reply < sent)) return "unconfirmed";
  const cutoff = sent.getTime() + responseDays * 86_400_000;
  if (now.getTime() < cutoff || !latestPull || latestPull.getTime() < cutoff || latestPull > now)
    return "pending";
  return reply && reply.getTime() < cutoff ? "reply" : "none";
}
