import assert from "node:assert/strict";
import { test } from "node:test";
import { LARGE_GEAR, LOOK_TRAIN, SMALL_GEAR, STORY_TRAIN, TURN_TRAIN } from "./mecg-gears.ts";

type Point = readonly [number, number];
type Gear = typeof SMALL_GEAR;

const turned = (gear: Gear, degrees: number): Point[] => {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return gear.points.map(([x, y]) => [gear.cx + (x - gear.cx) * cos - (y - gear.cy) * sin, gear.cy + (x - gear.cx) * sin + (y - gear.cy) * cos]);
};
const inside = ([px, py]: Point, outline: Point[]) => {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
const toSegment = ([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
// The stretch of one gear's outline that reaches into the other gear.
const reach = (outline: Point[], other: Gear) =>
  outline.map((point, i) => [point, outline[(i + 1) % outline.length]] as const)
    .filter(([[x, y]]) => Math.hypot(x - other.cx, y - other.cy) < other.tip + 2);

test("the gears sit a pitch-circle sum apart and share one tooth size", () => {
  const apart = Math.hypot(SMALL_GEAR.cx - LARGE_GEAR.cx, SMALL_GEAR.cy - LARGE_GEAR.cy);
  assert.ok(Math.abs(apart - (SMALL_GEAR.pitch + LARGE_GEAR.pitch)) < 1e-9);
  assert.equal(SMALL_GEAR.pitch / SMALL_GEAR.teeth, LARGE_GEAR.pitch / LARGE_GEAR.teeth);
});

test("teeth never touch through a full mesh cycle", () => {
  let tightest = Infinity;
  // One small-gear tooth pitch is 360 / teeth degrees; two pitches cover every relative position.
  for (let turn = 0; turn <= 720 / SMALL_GEAR.teeth; turn += 0.25) {
    const small = turned(SMALL_GEAR, turn);
    const large = turned(LARGE_GEAR, (-turn * SMALL_GEAR.teeth) / LARGE_GEAR.teeth);
    const smallReach = reach(small, LARGE_GEAR);
    const largeReach = reach(large, SMALL_GEAR);
    for (const [point] of smallReach) {
      assert.ok(!inside(point, large), `small gear cuts into the large one at ${turn} degrees`);
      for (const [a, b] of largeReach) tightest = Math.min(tightest, toSegment(point, a, b));
    }
    for (const [point] of largeReach) {
      assert.ok(!inside(point, small), `large gear cuts into the small one at ${turn} degrees`);
      for (const [a, b] of smallReach) tightest = Math.min(tightest, toSegment(point, a, b));
    }
  }
  // Under half a unit the gap closes up at the size the gears are drawn on a laptop.
  assert.ok(tightest > 0.6, `tightest gap was ${tightest.toFixed(3)} viewBox units`);
});

test("every neighbour in the home page's trains meshes without touching", () => {
  // Join's wide gear sits between the other two.
  const [hub, driver, follower] = LOOK_TRAIN;
  for (const train of [STORY_TRAIN, TURN_TRAIN, [driver, hub, follower]]) {
    for (let i = 1; i < train.length; i += 1) {
      const [a, b] = [train[i - 1], train[i]];
      assert.ok(Math.abs(Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.pitch + b.pitch)) < 1e-9);
      for (let turn = 0; turn <= 90; turn += 1) {
        const first = turned(a, turn * a.ratio);
        const second = turned(b, turn * b.ratio);
        for (const [point] of reach(first, b)) assert.ok(!inside(point, second), `gear ${i} is cut at ${turn} degrees`);
        for (const [point] of reach(second, a)) assert.ok(!inside(point, first), `gear ${i + 1} is cut at ${turn} degrees`);
      }
    }
    // Gears that are not neighbours keep well apart.
    train.forEach((a, i) => train.slice(i + 2).forEach(b => assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) > a.tip + b.tip)));
  }
});
