// The path the camera flies through a rush schedule. Depth stands for time: the further apart two dates are,
// the longer the flight between them. Pure numbers, so the page can lay the scene out on the server.

const DAY_MS = 86_400_000;
/** Pixels of depth per calendar day, with a floor so two events on one day still get room, and a cap for long breaks. */
const DEPTH_PER_DAY = 950;
const MIN_GAP = 1700;
const MAX_GAP = 6200;
/** Where each stop sits off the centre line: x in % of the stage width, y in % of its height. The camera swings between them. */
const SWAY = [[0, 0], [46, -12], [-34, 10], [30, 14], [-18, -8]] as const;

export type FlightStop = { z: number; x: number; y: number; share: number };
export type FlightDay = { key: string; label: string; z: number; x: number; y: number };

const DAY_NUMBER = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "UTC" });
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Detroit" });
const calendarDay = (iso: string) => Date.parse(`${DAY_KEY.format(new Date(iso))}T00:00:00Z`);

export function rushFlightPath(startsAt: readonly string[]): { stops: FlightStop[]; days: FlightDay[] } {
  const dates = startsAt.map(calendarDay);
  const depths: number[] = [];
  const days: FlightDay[] = [];
  dates.forEach((date, index) => {
    if (index === 0) { depths.push(0); return; }
    const gap = Math.max(0, Math.round((date - dates[index - 1]) / DAY_MS));
    const from = depths[index - 1];
    const depth = Math.min(MAX_GAP, Math.max(MIN_GAP, gap * DEPTH_PER_DAY));
    depths.push(from + depth);
    const [x0, y0] = SWAY[(index - 1) % SWAY.length];
    const [x1, y1] = SWAY[index % SWAY.length];
    // The days in between drift past on alternating sides of the path.
    for (let day = 1; day < gap; day += 1) {
      const t = day / gap;
      const side = day % 2 ? 1 : -1;
      const time = dates[index - 1] + day * DAY_MS;
      days.push({ key: new Date(time).toISOString().slice(0, 10), label: DAY_NUMBER.format(time), z: from + depth * t, x: x0 + (x1 - x0) * t + side * (34 + (day * 7) % 13), y: y0 + (y1 - y0) * t - side * (6 + (day * 11) % 17) });
    }
  });
  const end = depths[depths.length - 1] || 1;
  return {
    stops: depths.map((z, index) => ({ z, x: SWAY[index % SWAY.length][0], y: SWAY[index % SWAY.length][1], share: z / end })),
    days,
  };
}
