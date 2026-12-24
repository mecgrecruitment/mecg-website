import "server-only";
import { z } from "zod";
import { Refused, check } from "./contract.ts";
import { outreachOrigin } from "./session.ts";
export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders });
}
export function errorResponse(error: unknown) {
  if (error instanceof Refused) return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return json(
      {
        error:
          "Check the highlighted value. " +
          error.issues
            .slice(0, 3)
            .map((x) => x.path.join(" / ") + " — " + x.message)
            .join(" · "),
      },
      422,
    );
  if (error instanceof SyntaxError) return json({ error: "Check the request format." }, 400);
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (code === "23505" || code === "40001" || code === "40P01")
    return json({ error: "A record already exists or has changed. Reload before saving." }, 409);
  return json({ error: "The private workspace is unavailable. Check your session and retry." }, 503);
}
export function sameSite(request: Request, max: number, format: string) {
  check(
    request.headers.get("origin") === outreachOrigin() &&
      request.headers.get("x-mecg-workspace") === "outreach",
    "Open this action from the board workspace.",
    403,
  );
  check(request.headers.get("content-type")?.split(";")[0] === format, "Unsupported request format.", 415);
  const bytes = Number(request.headers.get("content-length") ?? "0");
  check(Number.isInteger(bytes) && bytes >= 0 && bytes <= max, "Upload is too large.", 413);
}
export async function bounded(request: Request, max: number) {
  const reader = request.body?.getReader();
  check(reader, "Missing request body.", 400);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.length;
    if (bytes > max) {
      await reader.cancel();
      throw new Refused("Upload is too large.", 413);
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}
