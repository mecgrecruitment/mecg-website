"use client";
// design-owner: client:MECG because this is the club's public rush site

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { FlightDay, FlightStop } from "@/lib/rush-flight";

// The same query switches the scene on in rush.css. Everyone else (Reduce Motion, very short windows, no script)
// keeps the plain list of dates.
const FLIGHT = "screen and (scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-height: 600px) and (forced-colors: none)";
const PERSPECTIVE = 1100;
// Share of each scroll step that the camera spends parked at a date.
const REST = 0.4;
// The camera trails the scroll by about this long, so a flick of the wheel glides.
const LAG_MS = 85;
const DUST_DEPTH = 3200;
const TIE = 237.5;
// How far short of the first date the camera starts while the scene is still scrolling into view.
const APPROACH = 1500;

const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** Scroll progress (0 to stops - 1) with a rest at each stop and a smooth glide between them. */
function glide(position: number) {
  const base = Math.floor(position);
  const t = clamp((position - base - REST / 2) / (1 - REST));
  return base + t * t * t * (t * (t * 6 - 15) + 10);
}

type Jump = { id: string; day: string; name: string; label: string };

/**
 * Rush dates as a flight through the month. Each date is a stop in 3D space, further away the later it is; the page's
 * own scroll moves the camera. All the parallax comes from real depth: the numeral, the photos and the card of a stop
 * sit at different distances, so one camera transform moves them at different speeds.
 */
export default function RushFlight({ stops, days, jumps, heading, children }: {
  stops: readonly FlightStop[];
  days: readonly FlightDay[];
  jumps: readonly Jump[];
  heading: ReactNode;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const passing = useRef<HTMLDivElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const ruler = useRef<HTMLElement>(null);

  useEffect(() => {
    const [root, view, scene, ol, between, canvas, nav] = [track.current, stage.current, world.current, list.current, passing.current, dust.current, ruler.current];
    if (!root || !view || !scene || !ol || !between || !canvas || !nav || stops.length < 2) return;
    const query = window.matchMedia(FLIGHT);
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const dayPlanes = [...between.children] as HTMLElement[];
    const buttons = [...nav.querySelectorAll<HTMLButtonElement>("button")];
    const last = stops.length - 1;
    const context = canvas.getContext("2d");

    let frame = 0;
    let near = false;
    let then = 0;
    let current = -1;
    let width = 0;
    let height = 0;
    // The camera: where it is, and where the scroll and the pointer want it.
    const camera = { at: Number.NaN, tiltX: 0, tiltY: 0, z: 0 };
    const pointer = { x: 0, y: 0 };

    // A fixed scatter, so the field looks the same on every visit.
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const points = Array.from({ length: 260 }, (_, index) => ({ x: random() * 2 - 1, y: random() * 2 - 1, z: random() * DUST_DEPTH, size: 1.1 + random() * 2, warm: index % 6 === 0 }));

    const measure = () => {
      width = view.clientWidth;
      height = view.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const wanted = () => {
      const box = root.getBoundingClientRect();
      const travel = box.height - height;
      // Below zero the scene is still entering, and the camera is on its way to the first date.
      if (box.top > 0) return -clamp(box.top / height);
      return clamp(travel > 0 ? -box.top / travel : 0) * last;
    };

    /** The line the camera follows, in stage pixels: straight from one date to the next. */
    const pathAt = (z: number) => {
      let index = 0;
      while (index < last - 1 && z > stops[index + 1].z) index += 1;
      const [a, c] = [stops[index], stops[index + 1]];
      const t = clamp((z - a.z) / (c.z - a.z));
      return [mix(a.x, c.x, t) * width / 100, mix(a.y, c.y, t) * height / 100];
    };

    // A lit track under the path with a tie for every quarter day, so distance and speed can be read off the ground.
    const drawTrack = (z: number, shiftX: number, shiftY: number) => {
      if (!context) return;
      const gauge = Math.min(620, width * 0.62);
      const first = Math.ceil((z - 700) / TIE);
      let before: number[] | undefined;
      for (let tie = first + 34; tie >= first; tie -= 1) {
        const depth = tie * TIE - z;
        const scale = PERSPECTIVE / (PERSPECTIVE + depth);
        const [px, py] = pathAt(tie * TIE);
        const x = width / 2 + (px - shiftX) * scale;
        const y = height / 2 + (py - shiftY + height * 0.5) * scale;
        const half = gauge * scale / 2;
        const alpha = clamp((7600 - depth) / 5200);
        const whole = tie % 4 === 0;
        context.lineWidth = Math.max(0.6, (whole ? 5 : 2) * scale);
        context.strokeStyle = whole ? `rgb(254 144 77 / ${alpha * 0.8})` : `rgb(144 183 252 / ${alpha * 0.4})`;
        context.beginPath();
        context.moveTo(x - half, y);
        context.lineTo(x + half, y);
        context.stroke();
        if (before) {
          context.lineWidth = Math.max(0.8, 3 * scale);
          context.strokeStyle = `rgb(144 183 252 / ${alpha * 0.6})`;
          context.beginPath();
          context.moveTo(before[0], before[2]);
          context.lineTo(x - half, y);
          context.moveTo(before[1], before[2]);
          context.lineTo(x + half, y);
          context.stroke();
        }
        before = [x - half, x + half, y];
      }
    };

    const draw = (z: number, shiftX: number, shiftY: number, bank: number, speed: number) => {
      if (!context) return;
      context.clearRect(0, 0, width, height);
      context.save();
      context.translate(width / 2, height / 2);
      context.rotate(-bank * Math.PI / 180);
      context.translate(-width / 2, -height / 2);
      drawTrack(z, shiftX, shiftY);
      const count = width < 700 ? points.length / 2 : points.length;
      for (let i = 0; i < count; i += 1) {
        const point = points[i];
        const depth = ((point.z - z) % DUST_DEPTH + DUST_DEPTH) % DUST_DEPTH + 60;
        const scale = PERSPECTIVE / (depth + 200);
        const x = width / 2 + (point.x * width * 0.95 - shiftX * 0.5) * scale;
        const y = height / 2 + (point.y * height * 0.95 - shiftY * 0.5) * scale;
        if (x < -80 || y < -80 || x > width + 80 || y > height + 80) continue;
        // The faster the camera, the longer the streak, pointing back at the centre of the view.
        const tail = Math.min(0.4, Math.abs(speed) * scale * 0.0012);
        const alpha = clamp((DUST_DEPTH - depth) / 1400) * clamp(depth / 260) * 0.9;
        context.strokeStyle = point.warm ? `rgb(254 144 77 / ${alpha})` : `rgb(144 183 252 / ${alpha})`;
        context.lineWidth = Math.min(4, point.size * scale * 0.8);
        context.lineCap = "round";
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + (width / 2 - x) * tail + 0.01, y + (height / 2 - y) * tail);
        context.stroke();
      }
      context.restore();
    };

    const paint = (now: number) => {
      frame = 0;
      if (!query.matches) return;
      const elapsed = then ? Math.min(64, now - then) : 16;
      const target = wanted();
      const follow = 1 - Math.exp(-elapsed / LAG_MS);
      // The first look starts where the page already is.
      camera.at = Number.isNaN(camera.at) ? target : mix(camera.at, target, follow);
      camera.tiltX = mix(camera.tiltX, pointer.x, follow * 0.6);
      camera.tiltY = mix(camera.tiltY, pointer.y, follow * 0.6);
      const settled = Math.abs(target - camera.at) < 0.0006 && Math.abs(pointer.x - camera.tiltX) + Math.abs(pointer.y - camera.tiltY) < 0.004;
      if (settled) { camera.at = target; camera.tiltX = pointer.x; camera.tiltY = pointer.y; }

      const position = glide(Math.max(0, camera.at));
      const from = Math.min(last, Math.floor(position));
      const to = Math.min(last, from + 1);
      const t = position - from;
      const z = mix(stops[from].z, stops[to].z, t) + Math.min(0, camera.at) * APPROACH;
      const x = mix(stops[from].x, stops[to].x, t) * width / 100;
      const y = mix(stops[from].y, stops[to].y, t) * height / 100;
      // The camera banks into each swing.
      const bank = Math.sin(t * Math.PI) * Math.sign(stops[to].x - stops[from].x) * 3.5;
      scene.style.transform = `rotateX(${(-camera.tiltY * 2.4).toFixed(3)}deg) rotateY(${(camera.tiltX * 3.2).toFixed(3)}deg) rotateZ(${(-bank).toFixed(3)}deg) translate3d(${(-x).toFixed(1)}px, ${(-y).toFixed(1)}px, ${z.toFixed(1)}px)`;

      // Parked at a date, only that date shows. Everything else comes up out of the dark once the camera moves.
      const nearest = Math.round(position);
      const moving = clamp(Math.abs(z - stops[nearest].z) / 420);
      rows.forEach((row, index) => {
        const d = (z - stops[index].z) / 1000;
        row.style.setProperty("--d", d.toFixed(4));
        row.style.setProperty("--go", (index === nearest ? 1 : moving).toFixed(3));
        row.toggleAttribute("data-off", (index !== nearest && moving === 0) || d > 1.25 || d < -3.7);
      });
      dayPlanes.forEach((plane, index) => {
        const d = z - days[index].z;
        plane.style.opacity = (Math.min(clamp((d + 2600) / 1500), clamp((700 - d) / 420)) * 0.85 * moving).toFixed(3);
      });
      nav.style.setProperty("--run", mix(stops[from].share, stops[to].share, t).toFixed(4));
      nav.style.setProperty("--run-even", (position / last).toFixed(4));
      if (nearest !== current) {
        current = nearest;
        rows.forEach((row, index) => row.toggleAttribute("data-current", index === nearest));
        buttons.forEach((button, index) => (index === nearest ? button.setAttribute("aria-current", "true") : button.removeAttribute("aria-current")));
      }
      draw(z, x, y, bank, then ? (z - camera.z) * (16 / elapsed) : 0);
      camera.z = z;

      // Nothing runs while the page is still.
      if (near && !settled) { then = now; frame = requestAnimationFrame(paint); } else then = 0;
    };
    const wake = () => { if (near && !frame && query.matches) frame = requestAnimationFrame(paint); };

    const goTo = (index: number, behavior: ScrollBehavior) => {
      const box = root.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + box.top + (box.height - height) * index / last, behavior });
    };
    const jump = (event: MouseEvent) => {
      const index = buttons.indexOf((event.target as Element).closest("button") as HTMLButtonElement);
      if (index >= 0) goTo(index, "smooth");
    };
    // Tabbing to a card's link brings its date to the front.
    const focus = (event: FocusEvent) => {
      if (!query.matches) return;
      const index = rows.findIndex(row => row.contains(event.target as Node));
      view.scrollLeft = 0;
      view.scrollTop = 0;
      if (index >= 0 && index !== Math.round(wanted())) goTo(index, "instant");
    };
    const move = (event: PointerEvent) => {
      if (!fine.matches) return;
      pointer.x = event.clientX / window.innerWidth * 2 - 1;
      pointer.y = event.clientY / window.innerHeight * 2 - 1;
      wake();
    };
    const resize = () => { measure(); wake(); };
    const observer = new IntersectionObserver(([entry]) => { near = entry.isIntersecting; wake(); }, { rootMargin: "160px 0px" });

    measure();
    observer.observe(root);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", resize);
    query.addEventListener("change", resize);
    view.addEventListener("pointermove", move);
    nav.addEventListener("click", jump);
    ol.addEventListener("focusin", focus);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", resize);
      query.removeEventListener("change", resize);
      view.removeEventListener("pointermove", move);
      nav.removeEventListener("click", jump);
      ol.removeEventListener("focusin", focus);
    };
  }, [stops, days]);

  return (
    <div ref={track} className="rush-flight" style={{ "--stops": stops.length } as CSSProperties}>
      <div ref={stage} className="rush-flight-stage">
        <canvas ref={dust} className="rush-flight-dust" aria-hidden="true" />
        {heading}
        <div ref={world} className="rush-flight-world">
          <div ref={passing} className="rush-flight-days" aria-hidden="true">
            {days.map(day => <span key={day.key} style={{ "--x": day.x, "--y": day.y, "--z": day.z } as CSSProperties}>{day.label}</span>)}
          </div>
          <ol ref={list} className="rush-events" role="list">{children}</ol>
        </div>
        <nav ref={ruler} className="rush-flight-ruler" aria-label="Jump to a rush date">
          {days.map(day => <i key={day.key} aria-hidden="true" style={{ "--at": day.z / (stops[stops.length - 1].z || 1) } as CSSProperties} />)}
          {jumps.map((stop, index) => (
            <button key={stop.id} type="button" aria-label={stop.label} style={{ "--at": stops[index].share, "--even": jumps.length > 1 ? index / (jumps.length - 1) : 0 } as CSSProperties}>
              <b>{stop.day}</b><span>{stop.name}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
