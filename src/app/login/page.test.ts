import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as nodeModule from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type AccountLayout from "@/components/account-layout";
import ts from "typescript";

type LoadResult = { format: string; shortCircuit?: boolean; source?: string };
type LoadHook = (url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) => LoadResult;
const { registerHooks } = nodeModule as unknown as { registerHooks: (hooks: { load: LoadHook }) => void };

registerHooks({
  load(url, context, nextLoad) {
    const path = url.split("?")[0]!;
    if (!path.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(path), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: "module", shortCircuit: true, source: outputText };
  },
});

test("configured login renders the Clerk flow with visible provider identity", async (t) => {
  t.mock.module("next/navigation", { namedExports: { redirect: () => { throw new Error("unexpected redirect"); } } });
  t.mock.module("next/image", {
    defaultExport: (props: Record<string, unknown>) => createElement("img", { alt: props.alt }),
  });
  const seen: { appearance?: ClerkAppearance; forceRedirectUrl?: string | null } = {};
  t.mock.module("@clerk/nextjs", {
    namedExports: {
      SignIn: ({ fallback, path, routing, signUpUrl, forceRedirectUrl, fallbackRedirectUrl, appearance }: {
        fallback: ReactElement;
        path: string;
        routing: string;
        signUpUrl: string;
        forceRedirectUrl: string | null;
        fallbackRedirectUrl: string;
        appearance: ClerkAppearance;
      }) => {
        seen.appearance = appearance;
        seen.forceRedirectUrl = forceRedirectUrl;
        return createElement("div", {
          "data-clerk-sign-in": true,
          "data-path": path,
          "data-routing": routing,
          "data-sign-up-url": signUpUrl,
          "data-force-redirect-url": forceRedirectUrl,
          "data-fallback-redirect-url": fallbackRedirectUrl,
        }, fallback);
      },
    },
  });
  t.mock.module("@/lib/auth", { namedExports: { currentDestination: async () => null } });
  t.mock.module("@/lib/env", { namedExports: { hasClerkRuntimeConfiguration: () => true } });
  let localization: ComponentProps<typeof AccountLayout>["localization"];
  t.mock.module("@/components/account-layout", {
    defaultExport: (props: ComponentProps<typeof AccountLayout>) => {
      localization = props.localization;
      return props.children;
    },
  });

  const specifier = "./[[...login]]/page.tsx?case=configured-clerk";
  const { default: LoginPage } = await import(specifier) as {
    default: (props: { searchParams: Promise<{ redirect_url?: string | string[] }> }) => Promise<ReactElement>;
  };
  const { default: LoginLayout } = await import("./layout.tsx");
  const { validatedRedirect } = await import("./[[...login]]/redirect.ts");
  const page = await LoginPage({ searchParams: Promise.resolve({ redirect_url: "/checkin/token-1?from=qr" }) });
  const markup = renderToStaticMarkup(LoginLayout({ children: page }));

  assert.match(markup, /data-clerk-sign-in="true"/);
  assert.match(markup, /data-path="\/login"/);
  assert.match(markup, /data-routing="path"/);
  assert.match(markup, /data-sign-up-url="\/apply\?redirect_url=%2Fcheckin%2Ftoken-1%3Ffrom%3Dqr"/);
  assert.equal(seen.forceRedirectUrl, "/checkin/token-1?from=qr");
  assert.match(markup, /Loading sign-in/);
  assert.match(markup, /role="status"/);
  assert.match(markup, /Powered by Clerk/);
  assert.match(markup, /MECG final presentations/);
  assert.equal(localization?.signIn?.start?.actionLink, "Apply to MECG");
  assert.match(localization?.signIn?.emailCode?.subtitle ?? "", /spam folder/);

  // Clerk supplies the heading for each step inside a single, borderless form column.
  const elements = seen.appearance?.elements ?? {};
  assert.equal(elements.header?.textAlign, "left");
  assert.equal(elements.footerItem?.display, "none", "Clerk's own 'Secured by Clerk' tag must stay hidden");
  assert.equal(elements.card?.boxShadow, "none");
  assert.equal(elements.cardBox?.boxShadow, "none");
  assert.equal(seen.appearance?.variables?.colorPrimary, "#3f63af");
  assert.equal(elements.formButtonPrimary?.background, "var(--color-mecg-orange)");
  assert.equal(seen.appearance?.variables?.borderRadius, "10px");

  // `appearance` is typed `any`, so a renamed or dropped Clerk element key would fail silently.
  const config = clerkElementsConfig();
  for (const key of Object.keys(elements)) {
    assert.ok(config.has(key), `unknown Clerk appearance element "${key}"`);
  }

  assert.equal(validatedRedirect("/checkin/token-1?from=qr#done"), "/checkin/token-1?from=qr#done");
  assert.equal(validatedRedirect("https://example.com/checkin/token-1"), null);
  assert.equal(validatedRedirect("//example.com/checkin/token-1"), null);
  assert.equal(validatedRedirect("/\\example.com/checkin/token-1"), null);
  assert.equal(validatedRedirect(["/checkin/one", "/checkin/two"]), null);

  const rejectedMarkup = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({ redirect_url: "https://example.com" }) }));
  assert.match(rejectedMarkup, /data-sign-up-url="\/apply"/);
  assert.equal(seen.forceRedirectUrl, null);
});

type ClerkAppearance = {
  variables?: Record<string, string>;
  elements?: Record<string, Record<string, string | number>>;
};

/** Element keys Clerk actually supports, read from the installed `ElementsConfig` type. */
function clerkElementsConfig(): Set<string> {
  const dir = fileURLToPath(new URL("../../../node_modules/@clerk/react/dist/", import.meta.url));
  const keys = new Set<string>();
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".d.mts"))) {
    const source = readFileSync(`${dir}${file}`, "utf8");
    const block = source.match(/type ElementsConfig = \{([\s\S]*?)\n\};/)?.[1];
    if (!block) continue;
    for (const [, key] of block.matchAll(/^\s{2}([A-Za-z0-9_]+):/gm)) keys.add(key!);
  }
  assert.ok(keys.size > 0, "could not read Clerk's ElementsConfig");
  return keys;
}
