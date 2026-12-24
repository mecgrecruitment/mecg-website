import { check } from "./contract.ts";
import type { AlertChannel } from "./sync.ts";

// A private relay maps the two audience names to the approved channel.
// No message body, address, company name, or credentials enter the notice.
export function relay(
  address: string,
  approvedOrigin: string,
  bearer: string,
  post: typeof fetch = fetch,
): AlertChannel {
  const endpoint = new URL(address);
  check(
    endpoint.origin === approvedOrigin &&
      endpoint.protocol === "https:" &&
      !endpoint.username &&
      !endpoint.password &&
      !endpoint.search &&
      !endpoint.hash &&
      bearer.length >= 24,
    "Check the approved private alert destination.",
  );
  return async (notice) => {
    const response = await post(endpoint, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + bearer,
        "Idempotency-Key": notice.id,
      },
      body: JSON.stringify({
        id: notice.id,
        audience: notice.audience,
        event: notice.kind,
        occurred: notice.created,
        mecgId: notice.company,
      }),
    });
    await response.body?.cancel();
    check(
      response.ok,
      "The alert relay has not acknowledged the notification. Delivery remains queued.",
      503,
    );
  };
}
