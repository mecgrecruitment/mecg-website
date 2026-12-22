"use client";
// design-owner: client:MECG because this is the club's public rush site

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import { LAG_MS, TALL_SCENE_QUERY, clamp, glide, mix } from "@/lib/scroll-motion";
import { GEARS_VIEWBOX, LARGE_GEAR, LOOK_TRAIN, SMALL_GEAR } from "./mecg-gears";

// The machine's own proportions, as shares of the wide gear's tip radius.
const WINDOW = 0.66;
const RING = 0.7;
const HOLE = 0.735;
const [HUB, DRIVER] = LOOK_TRAIN;

// Share of each scroll step spent at rest.
const REST = 0.3;
// Scroll, in shares of the window's height, to close the photo and then to pass each trait. rush.css reserves the same.
const CLOSE_STEP = 0.6;
const TRAIT_STEP = 0.3;
// How far the wide gear turns while the photo closes into it, and per trait after that (two teeth).
const CLOSE_TURN = 90;
const TRAIT_TURN = 45;

// The line of people in retreat-lake.jpg, as shares of the photo.
const PHOTO = { width: 2000, height: 1137, positionY: 0.35, faces: 0.5, line: 0.71, tall: 0.5 } as const;

type Spark = { x: number; y: number; vx: number; vy: number; life: number; span: number; size: number; };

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
 * of a gear. The four traits stay on screen together, and each turn of the gear lights the next one.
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
    const query = window.matchMedia(TALL_SCENE_QUERY);
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length; // the heading is stop 0, then one stop per trait
    const style = getComputedStyle(view);
    const colour = (name: string) => style.getPropertyValue(name).trim();
    const paint = { white: colour("--rush-white"), wash: colour("--rush-wash"), blue: colour("--rush-blue"), orange: colour("--rush-orange"), deep: colour("--rush-deep"), ember: colour("--color-mecg-orange-ink") };

    const hubTip = HUB.tip;
    const hubBody = new Path2D(HUB.rim);
    circle(hubBody, HUB.cx, HUB.cy, hubTip * HOLE);
    const hubRing = new Path2D();
    circle(hubRing, HUB.cx, HUB.cy, hubTip * RING);
    circle(hubRing, HUB.cx, HUB.cy, hubTip * WINDOW);
    const parts = [
      { gear: DRIVER, body: new Path2D(DRIVER.body), ring: new Path2D(DRIVER.ring), face: [paint.white, paint.wash], side: paint.blue, ringFace: [paint.orange, paint.orange], ringSide: paint.ember },
      { gear: HUB, body: hubBody, ring: hubRing, face: [paint.white, paint.wash], side: paint.blue, ringFace: [paint.orange, paint.orange], ringSide: paint.ember },
    ];

    let frame = 0;
    let near = false;
    let then = 0;
    let at = Number.NaN;
    let lit = 0;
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
      // The machine sits left of the words, or in whatever room they leave under the menu when the window is narrow.
      const menu = 64;
      const room = ol.offsetTop - menu;
      machine = width > 900
        ? { x: width * 0.27, y: height * 0.54, tip: Math.min(height * 0.35, width * 0.2) }
        : { x: width * 0.5, y: menu + room * 0.5, tip: Math.min(room * 0.44, width * 0.38) };
    };

    /** Scroll in stops. Below zero the scene is still rising into view, and past the last stop it is leaving. */
    const wanted = () => {
      const box = root.getBoundingClientRect();
      const travel = box.height - height;
      if (box.top > 0) return -clamp(box.top / height);
      if (box.bottom < height) return last + clamp(1 - box.bottom / height);
      const run = clamp(-box.top / travel) * (CLOSE_STEP + TRAIT_STEP * (last - 1));
      return run < CLOSE_STEP ? run / CLOSE_STEP : 1 + (run - CLOSE_STEP) / TRAIT_STEP;
    };

    // A few sparks leave along the tangent where the teeth meet, once per trait.
    const tangent = Math.atan2(DRIVER.cy - HUB.cy, DRIVER.cx - HUB.cx) + Math.PI / 2;
    const strike = (x: number, y: number) => {
      const scale = clamp(machine.tip / 300, 0.55, 1.2);
      for (let i = 0; i < 9; i += 1) {
        const angle = tangent + (Math.random() - 0.5) * 0.8;
        const speed = (260 + Math.random() * 420) * scale;
        sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, span: 0.35 + Math.random() * 0.4, size: (1.2 + Math.random() * 1.4) * scale });
      }
    };

    const drawSparks = (seconds: number) => {
      sparks = sparks.filter(spark => spark.life < spark.span);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineCap = "round";
      for (const spark of sparks) {
        spark.life += seconds;
        spark.vy += 980 * seconds;
        spark.vx *= 1 - 0.9 * seconds;
        spark.x += spark.vx * seconds;
        spark.y += spark.vy * seconds;
        const left = clamp(1 - spark.life / spark.span);
        context.globalAlpha = left;
        context.strokeStyle = paint.orange;
        context.lineWidth = spark.size * (0.4 + left * 0.6);
        context.beginPath();
        context.moveTo(spark.x, spark.y);
        context.lineTo(spark.x - spark.vx * 0.035, spark.y - spark.vy * 0.035);
        context.stroke();
      }
      context.globalAlpha = 1;
    };

    const drawMachine = (x: number, y: number, unit: number, turn: number) => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, board.width, board.height);
      const thick = unit * 1.5;
      const layers = 5;
      for (const { gear, body, ring, face, side, ringFace, ringSide } of parts) {
        const angle = turn * gear.ratio * Math.PI / 180;
        const [gx, gy] = [x + (gear.cx - HUB.cx) * unit, y + (gear.cy - HUB.cy) * unit];
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        const place = (shift: number) => {
          context.setTransform(ratio, 0, 0, ratio, 0, 0);
          context.translate(gx + shift * 0.55, gy + shift);
          context.rotate(angle);
          context.scale(unit, unit);
          context.translate(-gear.cx, -gear.cy);
        };
        // The light stays where it is while the gear turns under it.
        const shade = (from: string, to: string) => {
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
          context.fillStyle = shade(faces[0], faces[1]);
          context.fill(shape, "evenodd");
        }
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
      const focusX = (width - shownWide) / 2 + PHOTO.faces * shownWide;
      const focusY = (height - shownTall) * PHOTO.positionY + PHOTO.line * shownTall;
      // Never smaller than the part of the window that is on screen.
      const zoom = Math.max(mix(1, small * 2 / (PHOTO.tall * shownTall), close), Math.min(height, radius * 2) / shownTall, Math.min(width, radius * 2) / shownWide);
      // Keep the window full: no edge of the photo may come inside the visible part of the circle.
      const fill = (from: number, size: number, middle: number, stageSize: number) => clamp(from, Math.min(stageSize, middle + radius) - size, Math.max(0, middle - radius));
      const left = fill(mix(focusX, machine.x, close) - PHOTO.faces * shownWide * zoom, shownWide * zoom, x, width);
      const top = fill(mix(focusY, machine.y, close) - PHOTO.line * shownTall * zoom, shownTall * zoom, y, height);
      picture.style.clipPath = close === 0 ? "none" : `circle(${(radius + 1).toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;
      image.style.width = `${shownWide.toFixed(1)}px`;
      image.style.height = `${shownTall.toFixed(1)}px`;
      image.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${zoom.toFixed(4)})`;
      view.style.setProperty("--close", close.toFixed(4));

      const turn = (close - 1) * CLOSE_TURN + (trait + Math.min(0, at) + Math.max(0, at - last)) * TRAIT_TURN;
      const mesh = Math.atan2(DRIVER.cy - HUB.cy, DRIVER.cx - HUB.cx);
      const [meshX, meshY] = [x + HUB.pitch * unit * Math.cos(mesh), y + HUB.pitch * unit * Math.sin(mesh)];
      const reached = Math.round(position);
      if (reached !== lit && lit > 0 && reached > 0) strike(meshX, meshY);
      lit = reached;

      board.style.visibility = close > 0 ? "" : "hidden";
      drawMachine(x, y, unit, turn);
      drawSparks(elapsed / 1000);
      rows.forEach((row, index) => row.style.setProperty("--away", clamp(Math.abs(index + 1 - position)).toFixed(4)));

      // Nothing runs once the page is still and the last spark is out.
      if (near && (!settled || sparks.length > 0)) { then = now; frame = requestAnimationFrame(update); } else then = 0;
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
      <div ref={track} className="rush-look-track" style={{ "--traits": traits.length } as CSSProperties}>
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
              <li key={title} style={{ "--away": index ? 1 : 0 } as CSSProperties}>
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
