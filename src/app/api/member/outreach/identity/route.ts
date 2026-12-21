import { NextResponse } from "next/server";
import * as oidc from "openid-client";
import { cookies } from "next/headers";
import {
  authCookie,
  cookieOptions,
  flowCookie,
  outreachOrigin,
  seal,
  teamSession,
  unseal,
} from "@/lib/outreach/session";
import { secret } from "@/lib/outreach/runtime";
import { check } from "@/lib/outreach/contract";

export const dynamic = "force-dynamic";
function redirect(url: URL) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
export async function GET(request: Request) {
  try {
    const { user, binding } = await teamSession(false);
    const origin = outreachOrigin(),
      url = new URL(request.url);
    const callback = new URL("/api/member/outreach/identity", origin);
    const config = await oidc.discovery(
      new URL("https://accounts.google.com"),
      secret("GOOGLE_CLIENT_ID"),
      secret("GOOGLE_CLIENT_SECRET"),
    );
    if (!url.searchParams.has("code") && !url.searchParams.has("error")) {
      const state = oidc.randomState(),
        nonce = oidc.randomNonce(),
        verifier = oidc.randomPKCECodeVerifier();
      const next = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback.href,
        scope: "openid email",
        response_type: "code",
        hd: "umich.edu",
        state,
        nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        prompt: "select_account",
      });
      const response = redirect(next);
      response.cookies.set(flowCookie, seal({ kind: "flow", binding, state, nonce, verifier }, 600), {
        ...cookieOptions,
        maxAge: 600,
      });
      return response;
    }
    const flow = unseal((await cookies()).get(flowCookie)?.value);
    check(
      flow?.kind === "flow" && flow.binding === binding && !url.searchParams.has("error"),
      "Invalid Google session.",
      403,
    );
    callback.search = url.search;
    const tokens = await oidc.authorizationCodeGrant(config, callback, {
      expectedState: flow.state,
      expectedNonce: flow.nonce,
      pkceCodeVerifier: flow.verifier,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    check(
      claims?.hd === "umich.edu" &&
        claims.email_verified === true &&
        typeof claims.email === "string" &&
        claims.email.toLowerCase() === user.email.toLowerCase(),
      "Use the allowlisted university account.",
      403,
    );
    const response = redirect(new URL("/member/outreach", origin));
    response.cookies.set(flowCookie, "", { ...cookieOptions, maxAge: 0 });
    response.cookies.set(authCookie, seal({ kind: "google", binding }, 8 * 3600), {
      ...cookieOptions,
      maxAge: 8 * 3600,
    });
    return response;
  } catch {
    return new Response(
      "Sign-in was not completed. Return to Outreach and choose your approved university account.",
      { status: 403, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } },
    );
  }
}
