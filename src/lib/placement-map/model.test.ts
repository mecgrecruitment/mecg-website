import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CITIES, HOME_CITY_KEY, cityByKey, matchCity } from "./cities.ts";
import { MICHIGAN_VIEW, US_VIEW, WORLD_VIEW } from "./geometry.ts";
import { buildFilters, groupByCity, parsePlacementInput, parsePlacementsMap, pinMatches, toPins, topEmployers, type PlacementsMap } from "./model.ts";

const now = new Date("2026-12-17T12:00:00Z");
const form = { kind: "INTERNSHIP", year: 2026, employer: "Ford", role: "Strategy intern", cityKey: "dearborn-mi", personName: "" };

test("city keys are unique, well formed and on every view that should show them", () => {
  assert.equal(new Set(CITIES.map((city) => city.key)).size, CITIES.length);
  const migration = readFileSync(new URL("../../../supabase/migrations/20261217200000_member_placements_map.sql", import.meta.url), "utf8");
  const shape = new RegExp(/city_key ~ '([^']+)'/.exec(migration)![1]);
  const rpcCatalog = /cityKey' not in \(([\s\S]*?)\)/.exec(migration)![1];
  assert.deepEqual([...rpcCatalog.matchAll(/'([^']+)'/g)].map((match) => match[1]), CITIES.map((city) => city.key));
  for (const city of CITIES) {
    assert.match(city.key, shape, city.key);
    assert.ok(city.key.length <= 60);
    assert.ok(WORLD_VIEW.cities[city.key], `${city.key} missing from the world view (rerun npm run placement-map:generate)`);
  }
  for (const view of [US_VIEW, MICHIGAN_VIEW, WORLD_VIEW]) assert.ok(view.cities[HOME_CITY_KEY]);
  assert.ok(US_VIEW.cities["detroit-mi"] && !US_VIEW.cities["london"]);
  assert.ok(MICHIGAN_VIEW.cities["grand-rapids-mi"] && !MICHIGAN_VIEW.cities["new-york-ny"]);
});

test("free-text alumni cities match a listed city or nothing", () => {
  assert.equal(matchCity("Detroit, MI")?.key, "detroit-mi");
  assert.equal(matchCity("detroit michigan")?.key, "detroit-mi");
  assert.equal(matchCity("NYC")?.key, "new-york-ny");
  assert.equal(matchCity("New York, NY, USA")?.key, "new-york-ny");
  assert.equal(matchCity("São Paulo")?.key, "sao-paulo");
  assert.equal(matchCity("Bangalore, India")?.key, "bengaluru");
  assert.equal(matchCity("Remote"), undefined);
  assert.equal(matchCity(""), undefined);
});

test("placement input mirrors the database rules", () => {
  assert.deepEqual(parsePlacementInput({ ...form, employer: "  Ford ", role: " " }, now), { ok: true, value: { ...form, role: "" } });
  for (const bad of [
    { ...form, kind: "PART_TIME" }, { ...form, year: "2026" }, { ...form, year: 2026.5 }, { ...form, year: 2014 }, { ...form, year: 2029 },
    { ...form, employer: "  " }, { ...form, role: "x".repeat(121) }, { ...form, cityKey: "atlantis" }, { ...form, extra: 1 },
    Object.fromEntries(Object.entries(form).filter(([key]) => key !== "role")), null, [],
  ]) assert.equal(parsePlacementInput(bad, now).ok, false, JSON.stringify(bad));
  assert.equal(parsePlacementInput({ ...form, year: 2028 }, now).ok, true);
  assert.ok(cityByKey("dearborn-mi"));
});

const map: PlacementsMap = parsePlacementsMap({
  canManageAll: false,
  entries: [
    { id: "a", isMine: true, isBoardEntry: false, name: "Morgan", kind: "INTERNSHIP", year: 2026, employer: "Ford", role: "", cityKey: "dearborn-mi", revision: 1, updatedAt: "t" },
    { id: "b", isMine: false, isBoardEntry: false, name: "Riley", kind: "INTERNSHIP", year: 2026, employer: "Ford", role: "", cityKey: "dearborn-mi", revision: 1, updatedAt: "t" },
    { id: "c", isMine: false, isBoardEntry: true, name: "Jamie", kind: "INTERNSHIP", year: 2025, employer: "Deloitte", role: "", cityKey: "chicago-il", revision: 1, updatedAt: "t" },
    { id: "d", isMine: false, isBoardEntry: true, name: "Sam", kind: "FULL_TIME", year: 2024, employer: "BCG", role: "", cityKey: "london", revision: 1, updatedAt: "t" },
  ],
  alumni: [
    { id: "x", name: "Alex", employer: "Deloitte", role: "Analyst", location: "Chicago, IL", gradTerm: "Winter 2025" },
    { id: "y", name: "Pat", employer: "Ford", role: "", location: "Somewhere", gradTerm: "" },
  ],
});

test("pins, filters and groups", () => {
  const { pins, unplaced } = toPins(map);
  assert.equal(pins.length, 5);
  assert.deepEqual(unplaced.map((alum) => alum.id), ["y"]);
  assert.deepEqual(buildFilters(pins).map((filter) => [filter.key, filter.count]), [["internship-2026", 2], ["internship-2025", 1], ["alumni", 2], ["all", 5]]);
  assert.equal(pins.filter((pin) => pinMatches(pin, "alumni")).map((pin) => pin.name).join(), "Sam,Alex");
  const groups = groupByCity(pins);
  assert.deepEqual(groups.map((group) => [group.cityKey, group.pins.length]), [["chicago-il", 2], ["dearborn-mi", 2], ["london", 1]]);
  assert.deepEqual(topEmployers(pins)[0], { employer: "Deloitte", count: 2 });
});

test("malformed responses are refused", () => {
  for (const bad of [null, {}, { canManageAll: true, entries: [{}], alumni: [] }, { canManageAll: true, entries: [], alumni: [{ id: 1 }] },
    { canManageAll: true, entries: [{ ...map.entries[0], kind: "OTHER" }], alumni: [] }]) assert.throws(() => parsePlacementsMap(bad));
});

test("a state or country that disagrees with the city is not guessed", async () => {
  const { matchCity } = await import("./cities.ts");
  for (const text of ["Portland, ME", "Columbus, GA", "Arlington, TX", "London, ON", "Cambridge, UK", "Washington State", "Vancouver, WA", "Kansas City, KS", "Paris, Texas"]) {
    assert.equal(matchCity(text), undefined, text);
  }
  for (const [text, key] of [["Detroit, Michigan", "detroit-mi"], ["Chicago IL", "chicago-il"], ["Seattle, WA, USA", "seattle-wa"], ["Seattle, Washington State", "seattle-wa"],
    ["New York, New York", "new-york-ny"], ["Washington, D.C.", "washington-dc"], ["Toronto, Ontario, Canada", "toronto-on"], ["London, England", "london"],
    ["Bengaluru, India", "bengaluru"], ["San Francisco Bay Area", "san-francisco-ca"], ["Columbus, IN", "columbus-in"]]) {
    assert.equal(matchCity(text)?.key, key, text);
  }
});
