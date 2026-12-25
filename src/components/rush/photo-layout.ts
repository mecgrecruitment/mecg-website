// The arithmetic behind the /home photo table, kept free of the DOM so it can be tested.

export type Spot = { x: number; y: number; w: number; r: number };
export type Stage = { width: number; height: number; copyBottom: number; copyRight: number; buttonSpace: number };
type Print = { w: number; r: number; tall?: boolean };
type Shelf = { left: number; right: number; top: number; height: number; items: number[]; widths: number[] };

export function printHeight(width: number, tall?: boolean) {
  return 48 + (width - 24) * (tall ? 4 / 3 : 3 / 4);
}

// Small fixed offsets so the rows read as a scatter, not a grid. Fixed rather than random so
// server and client agree and a resize keeps every print near where it was.
const JITTER = [0.15, 0.85, 0.4, 0.95, 0.05, 0.6, 0.3, 0.75];

// Places the prints in the open parts of the table, clear of the heading and the button. Wide
// screens fill shelves beside the heading, then across below it, shrinking the prints until they
// fit. Phones stack two columns under the heading. `room` (phones) and `minHeight` (short wide
// screens) say how far the table has to grow to hold them; there is always one spot per photo.
export function layout(photos: readonly Print[], { width, height, copyBottom, copyRight, buttonSpace }: Stage): { spots: Spot[]; room?: number; minHeight?: number } {
  if (width < 640) {
    const pad = 16, gap = 12, w = Math.max(24, Math.floor((width - pad * 2 - gap) / 2));
    const columns = [copyBottom + 32, copyBottom + 72];
    const spots = photos.map((photo, i) => {
      const col = columns[0] <= columns[1] ? 0 : 1;
      const spot = { x: pad + col * (w + gap) + (JITTER[i % 8] - 0.5) * 8, y: columns[col], w, r: photo.r * 0.5 };
      columns[col] += printHeight(w, photo.tall) + gap;
      return spot;
    });
    return { spots, room: Math.ceil(Math.max(...columns) + buttonSpace - copyBottom) };
  }

  const pad = 32, gap = 28;
  let bottom = height - buttonSpace;
  // Bounded, a scale that overflows the table is refused. Unbounded always places every print.
  const fit = (scale: number, bounded: boolean) => {
    const shelves: Shelf[] = [];
    let y = pad, i = 0;
    while (i < photos.length) {
      const beside = y < copyBottom;
      const shelf: Shelf = { left: beside ? copyRight + gap * 2 : pad, right: width - pad, top: y, height: 0, items: [], widths: [] };
      let used = 0;
      while (i < photos.length) {
        let w = Math.round(photos[i].w * scale);
        if (!bounded && !beside) w = Math.min(w, width - pad * 2);
        const next = used + (shelf.items.length ? gap : 0) + w;
        if (next > shelf.right - shelf.left) break;
        shelf.items.push(i); shelf.widths.push(w); used = next;
        shelf.height = Math.max(shelf.height, printHeight(w, photos[i].tall));
        i++;
      }
      if (!shelf.items.length) {
        // Nothing fits beside the heading: carry on below it.
        if (beside) { y = copyBottom + gap; continue; }
        return null;
      }
      shelves.push(shelf);
      y += shelf.height + gap;
    }
    return !bounded || y - gap <= bottom ? shelves : null;
  };
  let scale = 1, shelves = fit(scale, true);
  while (!shelves && scale > 0.5) shelves = fit(scale -= 0.04, true);
  let minHeight: number | undefined;
  shelves ??= fit(0.5, false) ?? [];

  const used = shelves.length ? shelves[shelves.length - 1].top + shelves[shelves.length - 1].height : 0;
  // Too short even at the smallest size (a phone on its side): lengthen the table instead.
  if (used > bottom) {
    bottom = used;
    minHeight = Math.ceil(bottom + buttonSpace);
  }
  // Share the spare height between the shelves, but keep beside-heading shelves level with it.
  const spare = Math.max(0, bottom - used) / (shelves.length + 1);
  const spots: Spot[] = [];
  shelves.forEach((shelf, s) => {
    const top = shelf.top + spare * (s + (shelf.top < copyBottom ? 0 : 1)) * 0.8;
    const room = shelf.right - shelf.left - shelf.widths.reduce((a, b) => a + b, 0) - gap * (shelf.items.length - 1);
    const step = room / (shelf.items.length + 1);
    let x = shelf.left + step;
    shelf.items.forEach((i, k) => {
      const w = shelf.widths[k], j = JITTER[i % 8];
      const lift = (shelf.height - printHeight(w, photos[i].tall)) * j + Math.min(spare * 0.6, 24) * (j - 0.5);
      spots[i] = { x: x + Math.min(step * 0.4, 24) * (j - 0.5), y: top + lift, w, r: photos[i].r };
      x += w + gap + step;
    });
  });
  return { spots, minHeight };
}
