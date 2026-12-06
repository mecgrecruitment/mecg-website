import type { Page } from "@playwright/test";

export const leadReelPhoto = "/mecg/rush/chicago-trek-bean.jpg";

const reelPhotos = new Set([
  leadReelPhoto,
  "/mecg/rush/office-visit-mckinsey.jpg",
  "/mecg/rush/chicago-river.jpg",
]);

export async function serveReelPhotos(page: Page, beforePhoto?: (source: string) => void | Promise<void>) {
  // Serve the real photos without queueing image transformations on the shared test server.
  await page.route("**/_next/image?**", async route => {
    const source = new URL(route.request().url()).searchParams.get("url");
    if (!source || !reelPhotos.has(source)) return route.continue();
    await beforePhoto?.(source);
    await route.fulfill({ path: `public${source}` });
  });
}
