// design-owner: client:MECG because this is the club's public rush site
// The two gears from the MECG logo (public/logos/mecg-white.svg), redrawn as a
// true meshing pair so they can turn against each other. The logo's own gears
// have different tooth sizes and overlap, which reads as one blob once they move.
// Both gears here share one module (tooth size) and one tooth shape, so a tooth
// of one sits in a gap of the other with a hairline of clearance at every angle.

type Point = readonly [number, number];

const MODULE = 6; // tooth size in viewBox units; pitch radius = MODULE * teeth / 2
// Tooth shape, in modules. Straight-sided teeth are not self-correcting the way
// involute ones are, so these four numbers were picked by turning the pair through
// a full mesh cycle and keeping the tightest fit that never closes the gap.
const ADDENDUM = 0.6; // tip height above the pitch circle
const DEDENDUM = 0.8; // root depth below it
const TIP_HALF = 0.48; // half the tooth's width at the tip
const ROOT_HALF = 0.78; // and at the root
const TIP_ROUND = 0.1;
const ROOT_ROUND = 0.16;
// Hub proportions measured off the logo, as shares of the tip radius.
const HUB_HOLE = 0.37;
const RING_OUTER = 0.31;
const RING_INNER = 0.235;
// The small gear sits up and to the right of the large one, as in the logo.
const AXIS = (-49.6 * Math.PI) / 180;
const PAD = 1;

const fmt = (n: number) => n.toFixed(2);
// Half-circle arcs are drawn from the rounded radius, because an arc whose chord
// is a hair off its diameter lands visibly off-centre.
const circle = (cx: number, cy: number, radius: number) => {
  const r = Number(fmt(radius));
  return `M${fmt(cx - r)},${fmt(cy)}a${r},${r} 0 1,0 ${fmt(2 * r)},0a${r},${r} 0 1,0 ${fmt(-2 * r)},0z`;
};

/** Outline of a gear about (cx, cy). `phase` is the angle of the first tooth's centre line. */
function outline(teeth: number, cx: number, cy: number, phase: number) {
  const pitch = (MODULE * teeth) / 2;
  const tip = pitch + ADDENDUM * MODULE;
  const root = pitch - DEDENDUM * MODULE;
  const tipHalf = Math.asin((TIP_HALF * MODULE) / tip);
  const rootHalf = Math.asin((ROOT_HALF * MODULE) / root);
  const tipTurn = (TIP_ROUND * MODULE) / tip;
  const rootTurn = (ROOT_ROUND * MODULE) / root;
  const step = (2 * Math.PI) / teeth;
  const at = (radius: number, angle: number): Point => [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  const along = (from: Point, to: Point, distance: number): Point => {
    const t = distance / Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  };

  const points: Point[] = []; // flattened outline, used to check clearance
  let d = "";
  const line = (p: Point) => { points.push(p); d += `L${fmt(p[0])},${fmt(p[1])}`; };
  const curve = (control: Point, to: Point) => {
    const from = points[points.length - 1];
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const u = 1 - t;
      points.push([u * u * from[0] + 2 * u * t * control[0] + t * t * to[0], u * u * from[1] + 2 * u * t * control[1] + t * t * to[1]]);
    }
    d += `Q${fmt(control[0])},${fmt(control[1])} ${fmt(to[0])},${fmt(to[1])}`;
  };
  const arc = (radius: number, from: number, to: number) => {
    const steps = Math.max(2, Math.ceil((to - from) / 0.04));
    for (let i = 1; i <= steps; i++) points.push(at(radius, from + ((to - from) * i) / steps));
    const end = at(radius, to);
    d += `A${fmt(radius)},${fmt(radius)} 0 0,1 ${fmt(end[0])},${fmt(end[1])}`;
  };

  for (let k = 0; k < teeth; k++) {
    const mid = phase + k * step;
    const corners = [at(root, mid - rootHalf), at(tip, mid - tipHalf), at(tip, mid + tipHalf), at(root, mid + rootHalf)];
    if (k === 0) {
      const start = at(root, mid - rootHalf - rootTurn);
      points.push(start);
      d += `M${fmt(start[0])},${fmt(start[1])}`;
    }
    // Up the rising flank, across the tip, down the falling flank, along the root to the next tooth.
    curve(corners[0], along(corners[0], corners[1], ROOT_ROUND * MODULE));
    line(along(corners[1], corners[0], TIP_ROUND * MODULE));
    curve(corners[1], at(tip, mid - tipHalf + tipTurn));
    arc(tip, mid - tipHalf + tipTurn, mid + tipHalf - tipTurn);
    curve(corners[2], along(corners[2], corners[3], TIP_ROUND * MODULE));
    line(along(corners[3], corners[2], ROOT_ROUND * MODULE));
    curve(corners[3], at(root, mid + rootHalf + rootTurn));
    arc(root, mid + rootHalf + rootTurn, mid + step - rootHalf - rootTurn);
  }
  return { d: `${d}z`, points, pitch, tip, root };
}

function gear(teeth: number, cx: number, cy: number, phase: number) {
  const { d, points, pitch, tip, root } = outline(teeth, cx, cy, phase);
  return {
    cx, cy, teeth, pitch, tip, root, points,
    /** The toothed edge alone, for a gear with its own centre. */
    rim: d,
    body: d + circle(cx, cy, tip * HUB_HOLE),
    ring: circle(cx, cy, tip * RING_OUTER) + circle(cx, cy, tip * RING_INNER),
  };
}

const SMALL_TEETH = 8;
const LARGE_TEETH = 9;
const smallTip = MODULE * (SMALL_TEETH / 2 + ADDENDUM);
const largeTip = MODULE * (LARGE_TEETH / 2 + ADDENDUM);
const centres = (MODULE * (SMALL_TEETH + LARGE_TEETH)) / 2;
const largeX = PAD + largeTip;
const smallY = PAD + smallTip;
const smallX = largeX + centres * Math.cos(AXIS);
const largeY = smallY - centres * Math.sin(AXIS);

// At rest a small-gear tooth points straight at the large gear's hub and sits in
// the middle of a large-gear gap. Turning the small gear by t and the large one
// by -t * SMALL_TEETH / LARGE_TEETH keeps them that way.
export const SMALL_GEAR = gear(SMALL_TEETH, smallX, smallY, AXIS + Math.PI);
export const LARGE_GEAR = gear(LARGE_TEETH, largeX, largeY, AXIS + Math.PI / LARGE_TEETH);
export const GEARS_VIEWBOX = `0 0 ${fmt(smallX + smallTip + PAD)} ${fmt(largeY + largeTip + PAD)}`;

/**
 * The home page's gear train: the same teeth at more sizes, one gear per year of the story and one for
 * the reader. Each entry says which way the gear sits from the one before it, in degrees (0 is right, 90 is down).
 */
const TRAIN: readonly { teeth: number; bearing?: number }[] = [
  { teeth: 8 },
  { teeth: 12, bearing: 55 },
  { teeth: 16, bearing: 5 },
  { teeth: 20, bearing: -70 },
];

type TrainGear = ReturnType<typeof gear> & { ratio: number };

export function gearTrain(train: readonly { teeth: number; bearing?: number }[]): TrainGear[] {
  const gears: TrainGear[] = [];
  let phase = 0;
  train.forEach(({ teeth, bearing = 0 }, index) => {
    const previous = gears[index - 1];
    if (!previous) {
      gears.push({ ...gear(teeth, 0, 0, phase), ratio: 1 });
      return;
    }
    const angle = (bearing * Math.PI) / 180;
    const apart = (MODULE * (previous.teeth + teeth)) / 2;
    // Wherever the last gear's tooth sits off the line of centres, a gap of this one meets it there.
    const offset = phase - angle;
    phase = angle + Math.PI - (offset * previous.teeth) / teeth + Math.PI / teeth;
    gears.push({
      ...gear(teeth, previous.cx + apart * Math.cos(angle), previous.cy + apart * Math.sin(angle), phase),
      // Neighbours turn opposite ways, slower as they get larger.
      ratio: (-previous.ratio * previous.teeth) / teeth,
    });
  });
  return gears;
}

export const STORY_TRAIN = gearTrain(TRAIN);
/** The same train with the reader's gear meshed onto the end. */
export const TURN_TRAIN = gearTrain([{ teeth: 20 }, { teeth: 12, bearing: 150 }, { teeth: 8, bearing: 205 }]);
/** Join's machine: a wide gear whose centre is a window, the small gear that drives it and one more it drives. */
export const LOOK_TRAIN = [
  gearTrain([{ teeth: 16 }, { teeth: 8, bearing: -142 }]),
  gearTrain([{ teeth: 16 }, { teeth: 12, bearing: 74 }]),
].flatMap((pair, index) => (index ? pair.slice(1) : pair));
