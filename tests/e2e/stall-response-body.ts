import type { Page } from "@playwright/test";

/** A POST to `endpoint` answers with `status`, but its JSON body never arrives. */
export async function stallResponseBody(page: Page, endpoint: string, status: number) {
  await page.addInitScript(({ endpoint, status }) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).endsWith(endpoint) && init?.method === "POST") {
        const response = new Response("", { status });
        response.json = () => new Promise(() => {});
        return response;
      }
      return original(input, init);
    };
  }, { endpoint, status });
}
