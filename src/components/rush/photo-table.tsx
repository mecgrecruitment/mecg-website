"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

export type SparePrint = { src: string; alt: string; caption: string; detail: string; tall?: boolean };
export type TablePhoto = SparePrint & { r: number; w: number; featured?: boolean };

// Each visit deals a few spare prints into random slots of the same shape, so returning visitors see
// different photos. The server renders the base set; the swap happens on mount, below the first screen.
function deal(photos: TablePhoto[], spares: readonly SparePrint[]): TablePhoto[] {
  const dealt = [...photos];
  for (const spare of [...spares].sort(() => Math.random() - 0.5)) {
    if (Math.random() < 0.35) continue;
    const slots = dealt.map((photo, i) => (!photo.featured && Boolean(photo.tall) === Boolean(spare.tall) && photos[i] === photo ? i : -1)).filter(i => i >= 0);
    if (!slots.length) continue;
    const slot = slots[Math.floor(Math.random() * slots.length)];
    const { r, w } = dealt[slot];
    dealt[slot] = { ...spare, r, w };
  }
  return dealt;
}

type Motion = { x: number; y: number; r: number; vx: number; vy: number; raf: number };

function printHeight(width: number, tall?: boolean) {
  return 48 + (width - 24) * (tall ? 4 / 3 : 3 / 4);
}

type Spot = { x: number; y: number; w: number; r: number };
type Shelf = { left: number; right: number; top: number; height: number; items: number[]; widths: number[] };

// Small fixed offsets so the rows read as a scatter, not a grid. Fixed rather than random so
// server and client agree and a resize keeps every print near where it was.
const JITTER = [0.15, 0.85, 0.4, 0.95, 0.05, 0.6, 0.3, 0.75];

// Wide screens: three prints beside the heading and the rest in one row below it, all the same
// height and spaced evenly. Returns null when the window is too small for that to read well.
const TOP_ROW = 3;
function evenRows(photos: TablePhoto[], box: HTMLElement): Spot[] | null {
  const width = box.clientWidth;
  const copy = box.querySelector<HTMLElement>(".rush-table-copy");
  if (width <= 640 || !copy || photos.length <= TOP_ROW) return null;
  const copyRight = copy.offsetLeft + Math.min(copy.offsetWidth, copy.querySelector("h2")?.scrollWidth ?? copy.offsetWidth);
  const copyBottom = copy.offsetTop + copy.offsetHeight;
  const bottom = box.clientHeight - 40;
  // The least room between neighbours, enough that tilted corners never touch.
  const gap = 28;
  // Rows start below the site header, which floats over the table while it is on screen.
  const head = 80;
  const rows = [
    { items: photos.slice(0, TOP_ROW), left: copyRight, right: width },
    { items: photos.slice(TOP_ROW), left: 0, right: width },
  ];
  // An upright print is narrowed until it stands as tall as the landscape ones.
  const widthOf = (photo: TablePhoto, w: number) => Math.round(photo.tall ? (w - 24) * 9 / 16 + 24 : w);
  // Prints are drawn a step smaller than the largest that fits, leaving table to drag them around.
  const ROOMY = 0.84;
  for (let largest = 360; largest >= 160; largest -= 2) {
    const w = Math.round(largest * ROOMY);
    const height = printHeight(w);
    const free = bottom - head - 2 * height;
    const between = Math.max(24, free / 2);
    const first = head + (free - between) / 2;
    const tops = [first, Math.max(first + height + between, copyBottom + 24)];
    const full = printHeight(largest);
    const fits = bottom - head - 2 * full >= 24 && Math.max(head + full + 24, copyBottom + 24) + full <= bottom
      && rows.every(row => row.items.reduce((sum, photo) => sum + widthOf(photo, largest), 0) + gap * (row.items.length + 1) <= row.right - row.left);
    if (!fits) continue;
    return rows.flatMap((row, r) => {
      const widths = row.items.map(photo => widthOf(photo, w));
      const space = (row.right - row.left - widths.reduce((a, b) => a + b, 0)) / (widths.length + 1);
      let x = row.left + space;
      return row.items.map((photo, i) => {
        const spot = { x, y: tops[r], w: widths[i], r: photo.r * 0.6 };
        x += widths[i] + space;
        return spot;
      });
    });
  }
  return null;
}

// Places the prints in the open parts of the table, clear of the heading and the button. Wide
// screens fill shelves beside the heading, then across below it, shrinking the prints until they
// fit. Phones stack two columns under the heading and grow the table to hold them.
function layout(photos: TablePhoto[], box: HTMLElement): Spot[] {
  const width = box.clientWidth, height = box.clientHeight;
  const copy = box.querySelector<HTMLElement>(".rush-table-copy");
  const copyBottom = copy ? copy.offsetTop + copy.offsetHeight : 0;
  const bottomInset = 40;

  if (width <= 640) {
    const pad = 16, gap = 12, w = Math.floor((width - pad * 2 - gap) / 2);
    const columns = [copyBottom + 32, copyBottom + 72];
    const spots = photos.map((photo, i) => {
      const col = columns[0] <= columns[1] ? 0 : 1;
      const spot = { x: pad + col * (w + gap) + (JITTER[i % 8] - 0.5) * 8, y: columns[col], w, r: photo.r * 0.5 };
      columns[col] += printHeight(w, photo.tall) + gap;
      return spot;
    });
    box.style.setProperty("--rush-table-room", `${Math.ceil(Math.max(...columns) + bottomInset - copyBottom)}px`);
    return spots;
  }
  box.style.removeProperty("--rush-table-room");

  const pad = 32, gap = 28;
  const copyRight = copy ? copy.offsetLeft + Math.min(copy.offsetWidth, copy.querySelector("h2")?.scrollWidth ?? copy.offsetWidth) : 0;
  const bottom = height - bottomInset;
  const fit = (scale: number) => {
    const shelves: Shelf[] = [];
    let y = pad, i = 0;
    while (i < photos.length) {
      // Give the second row the full width when the heading ends near its top.
      if (shelves.length === 1 && y < copyBottom + gap && copyBottom - y < height * 0.2) {
        y = copyBottom + gap;
      }
      const beside = y < copyBottom + gap;
      const shelf: Shelf = { left: beside ? copyRight + gap * 2 : pad, right: width - pad, top: y, height: 0, items: [], widths: [] };
      let used = 0;
      while (i < photos.length) {
        const w = Math.round(photos[i].w * scale);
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
    return y - gap <= bottom ? shelves : null;
  };
  let scale = 1, shelves = fit(scale);
  while (!shelves && scale > 0.5) shelves = fit(scale -= 0.04);
  shelves ??= fit(0.5) ?? [];

  // Share the spare height between the shelves, but keep beside-heading shelves level with it.
  const used = shelves.length ? shelves[shelves.length - 1].top + shelves[shelves.length - 1].height : 0;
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
  return spots;
}

// Real club prints on a table. Visitors drag and throw them; arrow keys move the focused print.
// Each print also opens a full-size view without changing its position on the table.
export default function PhotoTable({ photos: basePhotos, spares = [], children }: { photos: TablePhoto[]; spares?: readonly SparePrint[]; children: React.ReactNode }) {
  const [photos, setPhotos] = useState(basePhotos);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the deal is random, so it must run after hydration to keep server and client HTML identical
    if (spares.length) setPhotos(deal(basePhotos, spares));
  }, [basePhotos, spares]);
  const table = useRef<HTMLElement>(null);
  const prints = useRef<(HTMLButtonElement | null)[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const draggedPrint = useRef<number | null>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const openPhoto = openIndex === null ? null : photos[openIndex];
  const isViewing = openIndex !== null;
  useEffect(() => {
    if (isViewing && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [isViewing]);

  function browse(direction: -1 | 1) {
    setOpenIndex(index => index === null ? null : (index + direction + photos.length) % photos.length);
  }
  const motion = useRef<Motion[]>(photos.map(() => ({ x: 0, y: 0, r: 0, vx: 0, vy: 0, raf: 0 })));
  const top = useRef(10);
  const glideTimeout = useRef<number | undefined>(undefined);
  // "Tidy" lines the prints up in straight rows; pressing again scatters them back. A drag leaves tidy mode.
  const [tidy, setTidy] = useState(false);
  const mode = useRef<"scatter" | "tidy">("scatter");

  const paint = (i: number) => {
    const el = prints.current[i], m = motion.current[i];
    if (!el) return;
    el.style.setProperty("--x", `${m.x}px`);
    el.style.setProperty("--y", `${m.y}px`);
    el.style.setProperty("--r", `${m.r.toFixed(1)}deg`);
  };

  const scatter = useCallback(() => {
    const box = table.current;
    if (!box) return;
    const spots = evenRows(photos, box) ?? layout(photos, box);
    photos.forEach((_, i) => {
      const el = prints.current[i];
      if (!el) return;
      el.style.setProperty("--w", `${spots[i].w}px`);
      const m = motion.current[i];
      cancelAnimationFrame(m.raf);
      m.x = spots[i].x;
      m.y = spots[i].y;
      m.r = spots[i].r;
      paint(i);
    });
  }, [photos]);

  // Straight rows in the open part of the table: beside the heading on wide screens, under it on phones.
  const straighten = useCallback(() => {
    const box = table.current;
    if (!box) return;
    // On wide screens, tidy is the same even arrangement with the tilt taken out.
    const even = evenRows(photos, box);
    if (even) {
      even.forEach((spot, i) => {
        const el = prints.current[i];
        if (!el) return;
        el.style.setProperty("--w", `${spot.w}px`);
        const m = motion.current[i];
        cancelAnimationFrame(m.raf);
        m.x = spot.x;
        m.y = spot.y;
        m.r = 0;
        paint(i);
      });
      return;
    }
    const width = box.clientWidth, height = box.clientHeight, phone = width <= 640;
    const cols = 3, gap = phone ? 8 : 24, pad = phone ? 16 : 32;
    const left = phone ? pad : Math.round(width * 0.4);
    const area = width - left - pad;
    let w = Math.floor((area - gap * (cols - 1)) / cols);
    const rows = Math.ceil(photos.length / cols);
    const rowHeight = (row: number, size: number) => Math.max(...photos.slice(row * cols, row * cols + cols).map((photo) => printHeight(size, photo.tall)));
    // Rows start level with the heading (clear of the floating header) and leave a gutter at the bottom.
    const copy = box.querySelector<HTMLElement>(".rush-table-copy");
    const start = phone ? (copy ? copy.offsetTop + copy.offsetHeight + 24 : pad) : (copy?.offsetTop ?? pad);
    const room = height - start - 40;
    const fullHeight = (size: number) => Array.from({ length: rows }, (_, row) => rowHeight(row, size)).reduce((a, b) => a + b, 0) + gap * (rows - 1);
    while (w > 80 && fullHeight(w) > room) w -= 8;
    const inset = Math.max(0, Math.floor((area - (cols * w + gap * (cols - 1))) / 2));
    let y = start;
    photos.forEach((photo, i) => {
      const el = prints.current[i];
      if (!el) return;
      const col = i % cols, row = Math.floor(i / cols);
      if (col === 0 && row > 0) y += rowHeight(row - 1, w) + gap;
      el.style.setProperty("--w", `${w}px`);
      const m = motion.current[i];
      cancelAnimationFrame(m.raf);
      m.x = left + inset + col * (w + gap);
      m.y = y;
      m.r = 0;
      paint(i);
    });
  }, [photos]);

  const arrange = useCallback(() => (mode.current === "tidy" ? straighten() : scatter()), [straighten, scatter]);

  useEffect(() => {
    arrange();
    const observer = new ResizeObserver(arrange);
    if (table.current) observer.observe(table.current);
    const motions = motion.current;
    return () => {
      observer.disconnect();
      window.clearTimeout(glideTimeout.current);
      motions.forEach(m => cancelAnimationFrame(m.raf));
    };
  }, [arrange]);

  // The button glides every print to its new place, so the change is visible even when nothing was moved.
  const toggleTidy = () => {
    const box = table.current;
    const next = mode.current === "tidy" ? "scatter" : "tidy";
    mode.current = next;
    setTidy(next === "tidy");
    if (box && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      box.dataset.gliding = "true";
      window.clearTimeout(glideTimeout.current);
      glideTimeout.current = window.setTimeout(() => { delete box.dataset.gliding; }, 620);
    }
    if (next === "tidy") straighten(); else scatter();
  };

  const raise = (i: number) => { const el = prints.current[i]; if (el) el.style.zIndex = String(++top.current); };

  const onPointerDown = (i: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const el = event.currentTarget, m = motion.current[i];
    cancelAnimationFrame(m.raf);
    draggedPrint.current = null;
    el.setPointerCapture(event.pointerId);
    raise(i);
    const start = { x: event.clientX, y: event.clientY, ox: m.x, oy: m.y };
    let last = { x: event.clientX, y: event.clientY, t: performance.now() };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (draggedPrint.current !== i) {
        if (Math.hypot(dx, dy) < 6 || (event.pointerType === "touch" && Math.abs(dx) <= Math.abs(dy))) return;
        draggedPrint.current = i;
        el.dataset.lift = "true";
        if (mode.current === "tidy") { mode.current = "scatter"; setTidy(false); }
      }
      const now = performance.now(), dt = Math.max(1, now - last.t);
      const speed = (delta: number) => Math.max(-32, Math.min(32, delta * 16 / dt));
      m.vx = speed(e.clientX - last.x);
      m.vy = speed(e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY, t: now };
      m.x = start.ox + dx;
      m.y = start.oy + dy;
      m.r = photos[i].r + m.vx * 0.6;
      paint(i);
    };
    const drop = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", drop);
      el.removeEventListener("pointercancel", drop);
      el.removeEventListener("lostpointercapture", drop);
      el.dataset.lift = "false";
      if (draggedPrint.current !== i || e.type !== "pointerup" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const box = table.current;
      if (!box) return;
      const maxX = box.clientWidth - el.offsetWidth + 40, maxY = box.clientHeight - el.offsetHeight + 40;
      // Integrate the same deceleration on both 60 Hz and high-refresh screens.
      let previous = performance.now();
      if (previous - last.t > 90) m.vx = m.vy = 0;
      const glide = (now: number) => {
        const elapsed = Math.max(0, Math.min(now - previous, 50));
        previous = now;
        const friction = 0.92 ** (elapsed / 16);
        const distance = 0.92 * (1 - friction) / (1 - 0.92);
        m.x += m.vx * distance;
        m.y += m.vy * distance;
        m.vx *= friction;
        m.vy *= friction;
        m.r += (photos[i].r - m.r) * (1 - friction);
        if (m.x < -40 || m.x > maxX) { m.vx *= -0.6; m.x = Math.min(maxX, Math.max(-40, m.x)); }
        if (m.y < -40 || m.y > maxY) { m.vy *= -0.6; m.y = Math.min(maxY, Math.max(-40, m.y)); }
        paint(i);
        if (Math.abs(m.vx) + Math.abs(m.vy) > 0.3 || Math.abs(photos[i].r - m.r) > 0.1) m.raf = requestAnimationFrame(glide);
      };
      m.raf = requestAnimationFrame(glide);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
    el.addEventListener("lostpointercapture", drop);
  };

  const onKeyDown = (i: number) => (event: React.KeyboardEvent<HTMLElement>) => {
    const step = event.shiftKey ? 64 : 16;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[event.key];
    if (!d) return;
    event.preventDefault();
    const m = motion.current[i];
    m.x += d[0]; m.y += d[1];
    paint(i);
  };

  return (
    <section ref={table} className="rush-table" aria-labelledby="rush-table-title">
      <div className="rush-table-copy">
        {children}
        <button type="button" className="rush-table-reset" onClick={toggleTidy} aria-pressed={tidy}>{tidy ? "Scatter them again" : "Tidy The Table"}</button>
      </div>
      {photos.map((photo, i) => (
        <button
          type="button"
          // Keyed by slot: a dealt spare reuses the print element, so focus and position survive the swap.
          key={i}
          ref={el => { prints.current[i] = el; }}
          className="rush-print"
          data-tall={photo.tall ? "true" : undefined}
          style={{ "--w": `${photo.w}px`, "--r": `${photo.r}deg` } as CSSProperties}
          aria-label={`View photo: ${photo.caption}`}
          aria-describedby="rush-table-hint"
          aria-haspopup="dialog"
          onPointerDown={onPointerDown(i)}
          onFocus={() => raise(i)}
          onKeyDown={onKeyDown(i)}
          onClick={event => {
            if (event.detail > 0 && draggedPrint.current === i) return;
            opener.current = event.currentTarget;
            setOpenIndex(i);
          }}
        >
          <span className="rush-print-img"><Image src={photo.src} alt="" fill sizes="(max-width: 640px) 50vw, 320px" draggable={false} /></span>
          <span className="rush-print-caption">{photo.caption}</span>
        </button>
      ))}
      <dialog
        ref={dialog}
        className="rush-photo-view"
        aria-labelledby="rush-photo-title"
        aria-describedby="rush-photo-description"
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          browse(event.key === "ArrowLeft" ? -1 : 1);
        }}
        onClose={() => {
          setOpenIndex(null);
          opener.current?.focus({ preventScroll: true });
        }}
      >
        <div className="rush-photo-view-head">
          <h2 id="rush-photo-title">{openPhoto?.caption}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close photo">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {openPhoto && openIndex !== null && (
          <>
            <div className="rush-photo-view-image">
              <Image src={openPhoto.src} alt={openPhoto.alt} fill sizes="(max-width: 760px) calc(100vw - 56px), 704px" />
            </div>
            <div className="rush-photo-view-foot">
              <div aria-live="polite" aria-atomic="true">
                <p id="rush-photo-description">{openPhoto.detail}</p>
                <p className="rush-photo-view-count"><span className="sr-only">Photo </span>{openIndex + 1} <span aria-hidden="true">/</span><span className="sr-only">of</span> {photos.length}</p>
              </div>
              {photos.length > 1 ? <div className="rush-photo-view-controls">
                <button type="button" onClick={() => browse(-1)} aria-label="Previous table photo">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 6-6 6 6 6" /></svg>
                </button>
                <button type="button" onClick={() => browse(1)} aria-label="Next table photo">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 6 6 6-6 6" /></svg>
                </button>
              </div> : null}
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
