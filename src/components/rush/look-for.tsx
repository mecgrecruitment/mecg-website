"use client";
// design-owner: client:MECG because this is the club's public rush site

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import { LAG_MS, SCENE_QUERY, clamp, glide, mix } from "@/lib/scroll-motion";
import { GEARS_VIEWBOX, LARGE_GEAR, LOOK_TRAIN, SMALL_GEAR } from "./mecg-gears";

// The machine's own proportions, as shares of the wide gear's tip radius.
const WINDOW = 0.66;
const RING = 0.7;
const HOLE = 0.735;
const [HUB, DRIVER, FOLLOWER] = LOOK_TRAIN;

// Share of each scroll step a trait spends at rest.
const REST = 0.34;
// How far the wide gear turns while the photo closes into it, and per trait after that.
const CLOSE_TURN = 150;
const TRAIT_TURN = 67.5; // three teeth, so it stops in mesh the same way each time
// Part of the turn that follows the scroll evenly. The gears creep while a trait rests and run while the next comes in.
const CREEP = 0.22;
const TOOTH = 360 / HUB.teeth;

// The line of people in retreat-lake.jpg, as shares of the photo.
const PHOTO = { width: 2000, height: 1137, positionY: 0.35, faces: [0.3, 0.75], line: 0.71, tall: 0.44 } as const;

const DIAL_SPAN = 34;

type Spark = { x: number; y: number; vx: number; vy: number; life: number; span: number; size: number; hot: boolean };

const circle = (path: Path2D, cx: number, cy: number, radius: number) => { path.moveTo(cx + radius, cy); path.arc(cx, cy, radius, 0, Math.PI * 2); };

function LogoGears() {
  const gear = (g: typeof SMALL_GEAR | typeof LARGE_GEAR, className: string) => (
    <g className={className} style={{ transformOrigin: `${g.cx}px ${g.cy}px` }}>
      <path d={g.body} fillRule="evenodd" />
      <path d={g.ring} fillRule="evenodd" />
    </g>
  );
  return (
    <svg className="rush-look-gears" viewBox={GEARS_VIEWBOX} aria-hidden="true" focusable="false">
      {gear(LARGE_GEAR, "rush-look-gear-large")}
      {gear(SMALL_GEAR, "rush-look-gear-small")}
    </svg>
  );
}

/**
 * The four traits, told by the logo's gears. The retreat photo fills the screen, then closes down until it is the centre
 * of a turning gear; each trait arrives on the next turn, with sparks where the teeth meet.
 * The canvas draws the machine. The photo and every word are ordinary page content, and without motion they simply stack.
 */
export default function LookFor({ traits }: { traits: readonly (readonly [string, string])[] }) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const [root, view, picture, board, ol] = [track.current, stage.current, photo.current, canvas.current, list.current];
    const image = picture?.querySelector("img");
    const context = board?.getContext("2d");
    if (!root || !view || !picture || !image || !board || !context || !ol) return;
    const query = window.matchMedia(SCENE_QUERY);
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length; // the heading is stop 0, then one stop per trait
    const style = getComputedStyle(view);
    const colour = (name: string) => style.getPropertyValue(name).trim();
    const paint = { white: colour("--rush-white"), wash: colour("--rush-wash"), blue: colour("--rush-blue"), light: colour("--rush-light"), orange: colour("--rush-orange"), deep: colour("--rush-deep"), ember: colour("--color-mecg-orange-ink") };

    const hubTip = HUB.tip;
    const hubBody = new Path2D(HUB.rim);
    circle(hubBody, HUB.cx, HUB.cy, hubTip * HOLE);
    const hubRing = new Path2D();
    circle(hubRing, HUB.cx, HUB.cy, hubTip * RING);
    circle(hubRing, HUB.cx, HUB.cy, hubTip * WINDOW);
    const parts = [
      { gear: FOLLOWER, body: new Path2D(FOLLOWER.body), ring: new Path2D(FOLLOWER.ring), face: [paint.blue, paint.deep], side: paint.deep, ringFace: [paint.blue, paint.deep], ringSide: paint.deep },
      { gear: DRIVER, body: new Path2D(DRIVER.body), ring: new Path2D(DRIVER.ring), face: [paint.white, paint.wash], side: paint.blue, ringFace: [paint.orange, paint.orange], ringSide: paint.ember },
      { gear: HUB, body: hubBody, ring: hubRing, face: [paint.white, paint.wash], side: paint.blue, ringFace: [paint.orange, paint.orange], ringSide: paint.ember },
    ];

    let frame = 0;
    let near = false;
    let then = 0;
    let at = Number.NaN;
    let turned = Number.NaN;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let machine = { x: 0, y: 0, tip: 1 };
    let sparks: Spark[] = [];

    const measure = () => {
      width = view.clientWidth;
      height = view.clientHeight;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      board.width = Math.round(width * ratio);
      board.height = Math.round(height * ratio);
      // The machine sits left of the words, or above them when the window is tall and narrow.
      machine = width > 900
        ? { x: width * 0.27, y: height * 0.54, tip: Math.min(height * 0.37, width * 0.215) }
        : { x: width * 0.5, y: height * 0.385, tip: Math.min(height * 0.235, width * 0.44) };
    };

    /** Scroll in stops. Below zero the scene is still rising into view, and past the last stop it is leaving. */
    const wanted = () => {
      const box = root.getBoundingClientRect();
      const travel = box.height - height;
      if (box.top > 0) return -clamp(box.top / height);
      if (box.bottom < height) return last + clamp(1 - box.bottom / height);
      return clamp(-box.top / travel) * last;
    };

    // Sparks leave along the tangent where the teeth meet: most over the top of the wide gear, the rest down its far side.
    const tangent = Math.atan2(DRIVER.cy - HUB.cy, DRIVER.cx - HUB.cx) + Math.PI / 2;
    let flash = 0;
    const strike = (x: number, y: number, count: number, force: number) => {
      const room = 420 - sparks.length;
      const scale = clamp(machine.tip / 300, 0.55, 1.2);
      flash = Math.max(flash, clamp(force * 0.8));
      for (let i = 0; i < Math.min(count, room); i += 1) {
        const angle = tangent + (i % 4 === 0 ? Math.PI : 0) + (Math.random() + Math.random() - 1) * 0.75;
        const speed = (240 + Math.random() ** 2 * 1150) * force * scale;
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, span: 0.4 + Math.random() * 0.9, size: (1.3 + Math.random() * 2.4) * scale, hot: Math.random() < 0.35 });
      }
    };

    const drawSparks = (seconds: number, meshX: number, meshY: number) => {
      sparks = sparks.filter(spark => spark.life < spark.span);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineCap = "round";
      if (flash > 0.02) {
        const reach = machine.tip * 0.62;
        const glow = context.createRadialGradient(meshX, meshY, 0, meshX, meshY, reach);
        glow.addColorStop(0, paint.orange);
        glow.addColorStop(1, `color-mix(in srgb, ${paint.orange} 0%, transparent)`);
        context.globalAlpha = flash * 0.7;
        context.fillStyle = glow;
        context.fillRect(meshX - reach, meshY - reach, reach * 2, reach * 2);
        flash *= Math.exp(-seconds * 7);
      } else flash = 0;
      for (const spark of sparks) {
        spark.life += seconds;
        spark.vy += 980 * seconds;
        spark.vx *= 1 - 0.9 * seconds;
        spark.x += spark.vx * seconds;
        spark.y += spark.vy * seconds;
        const left = clamp(1 - spark.life / spark.span);
        context.globalAlpha = left;
        context.strokeStyle = spark.hot ? paint.white : paint.orange;
        context.lineWidth = spark.size * (0.4 + left * 0.6);
        context.beginPath();
        context.moveTo(spark.x, spark.y);
        context.lineTo(spark.x - spark.vx * 0.045, spark.y - spark.vy * 0.045);
        context.stroke();
      }
      context.globalAlpha = 1;
    };

    const drawMachine = (x: number, y: number, unit: number, turn: number, reveal: number, dial: number) => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, board.width, board.height);
      const thick = unit * 3.4;
      const layers = 9;
      for (const { gear, body, ring, face, side, ringFace, ringSide } of parts) {
        const angle = turn * gear.ratio * Math.PI / 180;
        const [gx, gy] = [x + (gear.cx - HUB.cx) * unit, y + (gear.cy - HUB.cy) * unit];
        if (gx + gear.tip * unit < 0 || gy - gear.tip * unit > height) continue;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const place = (shift: number) => {
          context.setTransform(ratio, 0, 0, ratio, 0, 0);
          context.translate(gx + shift * 0.55, gy + shift);
          context.rotate(angle);
          context.scale(unit, unit);
          context.translate(-gear.cx, -gear.cy);
        };
        // The light stays where it is while the gear turns under it.
        const lit = (from: string, to: string) => {
          const [dx, dy] = [-0.5 * gear.tip, -0.86 * gear.tip];
          const [lx, ly] = [dx * cos + dy * sin, -dx * sin + dy * cos];
          const fill = context.createLinearGradient(gear.cx + lx, gear.cy + ly, gear.cx - lx, gear.cy - ly);
          fill.addColorStop(0.1, from);
          fill.addColorStop(1, to);
          return fill;
        };
        for (const [shape, faces, edge] of [[body, face, side], [ring, ringFace, ringSide]] as const) {
          context.fillStyle = edge;
          for (let layer = layers; layer > 0; layer -= 1) { place(thick * layer / layers); context.fill(shape, "evenodd"); }
          place(0);
          context.fillStyle = lit(faces[0], faces[1]);
          context.fill(shape, "evenodd");
        }
      }
      // The dial: one tick per trait on the side facing the words, and a line that runs to the current one.
      if (reveal > 0 && width > 900) {
        const radius = (hubTip + 4.6) * unit;
        const spot = (share: number) => (share - 0.5) * 2 * DIAL_SPAN * Math.PI / 180;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.lineCap = "round";
        context.globalAlpha = reveal * 0.32;
        context.strokeStyle = paint.light;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, radius, spot(0), spot(1));
        context.stroke();
        context.globalAlpha = reveal;
        context.strokeStyle = paint.orange;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(x, y, radius, spot(0), spot(Math.max(0.001, dial)));
        context.stroke();
        rows.forEach((_, index) => {
          const share = index / Math.max(1, rows.length - 1);
          const close = clamp(1 - Math.abs(dial - share) * (rows.length - 1) * 1.6);
          const reach = 5 + close * 9;
          context.strokeStyle = dial >= share - 0.02 ? paint.orange : paint.light;
          context.lineWidth = 3 + close * 1.5;
          context.beginPath();
          context.moveTo(x + (radius - 5) * Math.cos(spot(share)), y + (radius - 5) * Math.sin(spot(share)));
          context.lineTo(x + (radius + reach) * Math.cos(spot(share)), y + (radius + reach) * Math.sin(spot(share)));
          context.stroke();
        });
        context.globalAlpha = 1;
      }
    };

    const update = (now: number) => {
      frame = 0;
      if (!query.matches) return;
      const elapsed = then ? Math.min(64, now - then) : 16;
      const target = wanted();
      at = Number.isNaN(at) ? target : mix(at, target, 1 - Math.exp(-elapsed / LAG_MS));
      const settled = Math.abs(target - at) < 0.0005;
      if (settled) at = target;

      const position = glide(clamp(at, 0, last), REST);
      const close = clamp(position);
      const trait = Math.max(0, position - 1);

      // The photo's edge and the gear's window are one circle, from past the corners of the screen down to the hub.
      const wide = Math.hypot(width, height) / 2 * 1.12;
      const small = machine.tip * WINDOW;
      const radius = wide * (small / wide) ** close;
      const x = mix(width / 2, machine.x, close);
      const y = mix(height / 2, machine.y, close);
      const unit = radius / WINDOW / hubTip;

      // Where the photo lies when it covers the stage, then how it moves so the people end up in the window.
      const cover = Math.max(width / PHOTO.width, height / PHOTO.height);
      const [shownWide, shownTall] = [PHOTO.width * cover, PHOTO.height * cover];
      const faces = mix(PHOTO.faces[0], PHOTO.faces[1], clamp(trait / Math.max(1, last - 1)));
      const focusX = (width - shownWide) / 2 + faces * shownWide;
      const focusY = (height - shownTall) * PHOTO.positionY + PHOTO.line * shownTall;
      // Never smaller than the part of the window that is on screen.
      const zoom = Math.max(mix(1, small * 2 / (PHOTO.tall * shownTall), close), Math.min(height, radius * 2) / shownTall, Math.min(width, radius * 2) / shownWide);
      // Keep the window full: no edge of the photo may come inside the visible part of the circle.
      const fill = (from: number, size: number, middle: number, stageSize: number) => clamp(from, Math.min(stageSize, middle + radius) - size, Math.max(0, middle - radius));
      const left = fill(mix(focusX, machine.x, close) - faces * shownWide * zoom, shownWide * zoom, x, width);
      const top = fill(mix(focusY, machine.y, close) - PHOTO.line * shownTall * zoom, shownTall * zoom, y, height);
      picture.style.clipPath = close === 0 ? "none" : `circle(${(radius + 1).toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
      image.style.width = `${shownWide.toFixed(1)}px`;
      image.style.height = `${shownTall.toFixed(1)}px`;
      image.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${zoom.toFixed(4)})`;
      view.style.setProperty("--close", close.toFixed(4));
      view.style.setProperty("--head", position.toFixed(4));

      const creep = clamp(at, 0, last) - position;
      const turn = (close - 1) * CLOSE_TURN + (trait + creep * CREEP) * TRAIT_TURN + (Math.min(0, at) + Math.max(0, at - last)) * TRAIT_TURN;
      const mesh = Math.atan2(DRIVER.cy - HUB.cy, DRIVER.cx - HUB.cx);
      const [meshX, meshY] = [x + HUB.pitch * unit * Math.cos(mesh), y + HUB.pitch * unit * Math.sin(mesh)];
      const speed = Number.isNaN(turned) ? 0 : Math.abs(turn - turned) / elapsed;
      // Every tooth that passes strikes; the faster it goes, the more it throws.
      if (!Number.isNaN(turned) && close > 0.55 && Math.floor(turn / TOOTH) !== Math.floor(turned / TOOTH)) strike(meshX, meshY, 14 + Math.min(56, speed * 420), clamp(0.55 + speed * 3, 0.55, 1.2));
      turned = turn;

      const reveal = clamp((close - 0.8) / 0.2);
      board.style.visibility = close > 0 ? "" : "hidden";
      drawMachine(x, y, unit, turn, reveal, trait / Math.max(1, last - 1));
      drawSparks(elapsed / 1000, meshX, meshY);
      rows.forEach((row, index) => {
        const offset = clamp(index + 1 - position, -2, 2);
        row.style.setProperty("--offset", offset.toFixed(4));
        row.style.setProperty("--away", Math.abs(offset).toFixed(4));
      });

      // Nothing runs once the page is still and the last spark is out.
      if (near && (!settled || sparks.length > 0 || flash > 0)) { then = now; frame = requestAnimationFrame(update); } else then = 0;
    };
    const wake = () => { if (near && !frame && query.matches) frame = requestAnimationFrame(update); };
    const resize = () => {
      measure();
      if (!query.matches) { picture.style.clipPath = ""; Object.assign(image.style, { transform: "", width: "100%", height: "100%" }); }
      wake();
    };
    const observer = new IntersectionObserver(([entry]) => { near = entry.isIntersecting; wake(); }, { rootMargin: "160px 0px" });

    resize();
    observer.observe(root);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", resize);
    query.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", resize);
      query.removeEventListener("change", resize);
    };
  }, [traits]);

  return (
    <section id="what-we-look-for" className="rush-look" aria-labelledby="look-title">
      <div ref={track} className="rush-look-track" style={{ "--stops": traits.length + 1 } as CSSProperties}>
        <div ref={stage} className="rush-look-stage">
          <div ref={photo} className="rush-look-photo">
            <Image src="/mecg/rush/retreat-lake.jpg" alt="The club together on a lake beach on a fall retreat" fill sizes="(max-width: 900px) 220vw, 110vw" />
          </div>
          <canvas ref={canvas} className="rush-look-machine" aria-hidden="true" />
          <div className="rush-look-head">
            <h2 id="look-title" className="rush-display">What We <span>Look For</span></h2>
            <div className="rush-look-intro">
              <LogoGears />
              <p>Every round of rush comes back to the same four things. None of them takes consulting experience.</p>
            </div>
          </div>
          <ol ref={list} className="rush-look-traits" role="list">
            {traits.map(([title, copy], index) => (
              <li key={title} style={{ "--offset": Math.min(2, index + 1), "--away": Math.min(2, index + 1) } as CSSProperties}>
                <h3 className="rush-display">{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
