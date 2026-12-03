"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

export type TablePhoto = { src: string; alt: string; caption: string; tall?: boolean; x: number; y: number; r: number; w: number };
export type SparePrint = Pick<TablePhoto, "src" | "alt" | "caption" | "tall">;

// Each visit deals a few spare prints into random slots of the same shape, so returning visitors see
// different photos. The server renders the base set; the swap happens on mount, below the first screen.
function deal(photos: TablePhoto[], spares: readonly SparePrint[]): TablePhoto[] {
  const dealt = [...photos];
  for (const spare of [...spares].sort(() => Math.random() - 0.5)) {
    if (Math.random() < 0.35) continue;
    const slots = dealt.map((photo, i) => (Boolean(photo.tall) === Boolean(spare.tall) && photos[i] === photo ? i : -1)).filter(i => i >= 0);
    if (!slots.length) continue;
    const slot = slots[Math.floor(Math.random() * slots.length)];
    dealt[slot] = { ...dealt[slot], src: spare.src, alt: spare.alt, caption: spare.caption };
  }
  return dealt;
}

type Motion = { x: number; y: number; r: number; vx: number; vy: number; raf: number };

// Real chapter prints on a table. Visitors drag and throw them; arrow keys move the focused print.
// The prints are ordinary figures in the HTML, so without JavaScript they still sit where the layout puts them.
export default function PhotoTable({ photos: basePhotos, spares = [], children }: { photos: TablePhoto[]; spares?: readonly SparePrint[]; children: React.ReactNode }) {
  const [photos, setPhotos] = useState(basePhotos);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the deal is random, so it must run after hydration to keep server and client HTML identical
    if (spares.length) setPhotos(deal(basePhotos, spares));
  }, [basePhotos, spares]);
  const table = useRef<HTMLElement>(null);
  const prints = useRef<(HTMLElement | null)[]>([]);
  const motion = useRef<Motion[]>(photos.map(() => ({ x: 0, y: 0, r: 0, vx: 0, vy: 0, raf: 0 })));
  const top = useRef(10);

  const paint = (i: number) => {
    const el = prints.current[i], m = motion.current[i];
    if (!el) return;
    el.style.setProperty("--x", `${m.x}px`);
    el.style.setProperty("--y", `${m.y}px`);
    el.style.setProperty("--r", `${m.r.toFixed(1)}deg`);
  };

  const layout = useCallback(() => {
    const box = table.current;
    if (!box) return;
    const width = box.clientWidth, height = box.clientHeight, phone = width < 640;
    photos.forEach((photo, i) => {
      const el = prints.current[i];
      if (!el) return;
      const w = phone ? Math.round(width * 0.5) : photo.w;
      el.style.setProperty("--w", `${w}px`);
      const m = motion.current[i];
      cancelAnimationFrame(m.raf);
      if (phone) {
        m.x = (i % 3) * (width - w) / 2 + (i % 2 ? 8 : -8);
        m.y = height - 400 + Math.floor(i / 3) * 120 + (i % 3) * 24;
      } else {
        m.x = Math.min(width - w + 24, photo.x * width);
        m.y = photo.y * height;
      }
      m.r = photo.r;
      paint(i);
    });
  }, [photos]);

  useEffect(() => {
    layout();
    const observer = new ResizeObserver(layout);
    if (table.current) observer.observe(table.current);
    return () => observer.disconnect();
  }, [layout]);

  const raise = (i: number) => { const el = prints.current[i]; if (el) el.style.zIndex = String(++top.current); };

  const onPointerDown = (i: number) => (event: React.PointerEvent<HTMLElement>) => {
    const el = event.currentTarget, m = motion.current[i];
    cancelAnimationFrame(m.raf);
    el.setPointerCapture(event.pointerId);
    el.dataset.lift = "true";
    raise(i);
    const start = { x: event.clientX, y: event.clientY, ox: m.x, oy: m.y };
    let last = { x: event.clientX, y: event.clientY, t: performance.now() };
    const move = (e: PointerEvent) => {
      const now = performance.now(), dt = Math.max(1, now - last.t);
      m.vx = ((e.clientX - last.x) / dt) * 16;
      m.vy = ((e.clientY - last.y) / dt) * 16;
      last = { x: e.clientX, y: e.clientY, t: now };
      m.x = start.ox + e.clientX - start.x;
      m.y = start.oy + e.clientY - start.y;
      m.r = photos[i].r + m.vx * 0.6;
      paint(i);
    };
    const drop = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", drop);
      el.removeEventListener("pointercancel", drop);
      el.dataset.lift = "false";
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const box = table.current!;
      const maxX = box.clientWidth - el.offsetWidth + 40, maxY = box.clientHeight - el.offsetHeight + 40;
      const glide = () => {
        m.vx *= 0.92; m.vy *= 0.92;
        m.r += (photos[i].r - m.r) * 0.08;
        m.x += m.vx; m.y += m.vy;
        if (m.x < -40 || m.x > maxX) { m.vx *= -0.6; m.x = Math.min(maxX, Math.max(-40, m.x)); }
        if (m.y < -40 || m.y > maxY) { m.vy *= -0.6; m.y = Math.min(maxY, Math.max(-40, m.y)); }
        paint(i);
        if (Math.abs(m.vx) + Math.abs(m.vy) > 0.3) m.raf = requestAnimationFrame(glide);
      };
      m.raf = requestAnimationFrame(glide);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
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
      <div className="rush-table-copy">{children}</div>
      {photos.map((photo, i) => (
        <figure
          // Keyed by slot: a dealt spare reuses the print element, so focus and position survive the swap.
          key={i}
          ref={el => { prints.current[i] = el; }}
          className="rush-print"
          data-tall={photo.tall ? "true" : undefined}
          style={{ "--w": `${photo.w}px`, "--r": `${photo.r}deg` } as CSSProperties}
          tabIndex={0}
          aria-label={`${photo.caption}. Arrow keys move this photo.`}
          onPointerDown={onPointerDown(i)}
          onFocus={() => raise(i)}
          onKeyDown={onKeyDown(i)}
        >
          <div className="rush-print-img"><Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 640px) 50vw, 320px" draggable={false} /></div>
          <figcaption>{photo.caption}</figcaption>
        </figure>
      ))}
      <button type="button" className="rush-table-reset" onClick={layout}>Tidy the table</button>
    </section>
  );
}
