import assert from "node:assert/strict";
import test from "node:test";
import { layout, printHeight } from "./photo-layout";

// The six prints on /home, plus a longer and an emptier table.
const HOME = [
  { w: 230, r: 5, tall: true }, { w: 344, r: 3 }, { w: 300, r: -5 },
  { w: 260, r: 6 }, { w: 290, r: 7 }, { w: 290, r: 4 },
];
const SETS = [HOME, [...HOME, ...HOME], HOME.slice(0, 1), []];
const WIDTHS = [100, 200, 320, 390, 639, 640, 667, 844, 896, 932, 1024, 1280, 1440, 1920, 2560];
const HEIGHTS = [0, 100, 320, 375, 390, 430, 568, 720, 844, 940];

test("every photo gets a finite spot inside the stage, however small the window", () => {
  for (const photos of SETS) for (const width of WIDTHS) for (const height of HEIGHTS) {
    for (const copyBottom of [0, 180, 320]) for (const copyRight of [0, 420, width]) {
      const at = `${photos.length} photos, ${width}x${height}, copy ${copyRight}x${copyBottom}`;
      const { spots, room, minHeight } = layout(photos, { width, height, copyBottom, copyRight, buttonSpace: 84 });
      assert.equal(spots.filter(Boolean).length, photos.length, at);
      assert.equal(spots.length, photos.length, at);
      // Phones grow by their padding, short wide screens by min-height.
      const stageHeight = room === undefined ? Math.max(height, minHeight ?? 0) : copyBottom + room;
      spots.forEach((spot, i) => {
        assert.ok([spot.x, spot.y, spot.w, spot.r].every(Number.isFinite) && spot.w > 0, at);
        assert.ok(spot.x >= 0 && spot.x + spot.w <= width, `${at}: print ${i} off the side`);
        assert.ok(spot.y >= 0 && spot.y + printHeight(spot.w, photos[i].tall) <= stageHeight, `${at}: print ${i} off the end`);
      });
    }
  }
});

test("a table that already fits is not lengthened", () => {
  const { minHeight } = layout(HOME, { width: 1440, height: 900, copyBottom: 320, copyRight: 520, buttonSpace: 84 });
  assert.equal(minHeight, undefined);
});
