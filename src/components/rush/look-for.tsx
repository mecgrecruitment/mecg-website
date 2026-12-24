"use client";
// design-owner: client:MECG because this is the club's public rush site

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import { LAG_MS, TALL_SCENE_QUERY, clamp, glide, mix } from "@/lib/scroll-motion";
import { GEARS_VIEWBOX, LARGE_GEAR, LOOK_WHEEL, SMALL_GEAR } from "./mecg-gears";

// Share of each scroll step spent at rest.
const REST = 0.3;
// Scroll, in shares of the window's height, to bring the wheel up and then to pass each trait. rush.css reserves the same.
const CLOSE_STEP = 0.6;
const TRAIT_STEP = 0.3;
// One trait to the next is four teeth of the wheel.
const SPACING = (4 * 360) / LOOK_WHEEL.teeth;
// Gap between a trait and the tip of its tooth, in px.
const LIFT = 18;

// The line of people in retreat-lake.jpg, as shares of the photo.
const PHOTO = { width: 2000, height: 1137, positionY: 0.35, faces: 0.5, line: 0.71, tall: 0.5, heads: 0.43 } as const;

// One tooth's slice of the wheel, from just above the roots to past the tip, so the trait's tooth can be painted on its own
// without the fillets either side of it.
const toothSlice = () => {
  const half = Math.PI / LOOK_WHEEL.teeth;
  const inner = LOOK_WHEEL.root + (LOOK_WHEEL.tip - LOOK_WHEEL.root) * 0.2;
  const slice = new Path2D();
  slice.arc(0, 0, LOOK_WHEEL.tip * 1.1, -half, half);
  slice.arc(0, 0, inner, half, -half, true);
  slice.closePath();
  return slice;
};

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
 * The four traits, carried on one of the logo's gears. The retreat photo fills the screen, then a wheel cut from it rises
 * until the club sits inside its rim. Each trait rides above its own orange tooth, and each step of scroll turns the wheel
 * four teeth, so the next trait rolls up to the top and the last one rolls away.
 * The canvas paints the navy around the wheel and the orange teeth. The photo and every word are ordinary page content,
 * and without motion they simply stack.
 */
export default function LookFor({ traits }: { traits: readonly (readonly [string, string])[] }) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const [root, view, picture, board, title, ol] = [track.current, stage.current, photo.current, canvas.current, head.current, list.current];
    const image = picture?.querySelector("img");
    const context = board?.getContext("2d");
    if (!root || !view || !picture || !image || !board || !context || !title || !ol) return;
    const query = window.matchMedia(TALL_SCENE_QUERY);
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length; // the heading is stop 0, then one stop per trait
    const style = getComputedStyle(view);
    const colour = (name: string) => style.getPropertyValue(name).trim();
    const paint = { deep: colour("--rush-deep"), orange: colour("--rush-orange"), blue: colour("--rush-blue"), light: colour("--rush-light") };
    /** A brand colour at some opacity, for the gradients. */
    const tint = (hex: string, alpha: number) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
    };
    const rim = new Path2D(LOOK_WHEEL.rim);
    const slice = toothSlice();

    let frame = 0;
    let near = false;
    let then = 0;
    let at = Number.NaN;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let radius = 1; // the wheel's tip radius on screen
    let rest = 0; // where the top of the wheel settles
    let start = 0; // and where it starts, high enough that the whole screen is inside it

    const measure = () => {
      width = view.clientWidth;
      height = view.clientHeight;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      board.width = Math.round(width * ratio);
      board.height = Math.round(height * ratio);
      // Wide enough that the rim stays nearly level across the screen and clear of the faces at the sides.
      radius = Math.max(width * 1.4, height * 0.9);
      // The wheel settles just under the tallest trait, which sits under the heading.
      const tallest = Math.max(...rows.map(row => row.offsetHeight));
      const below = title.offsetTop + (title.querySelector("h2")?.offsetHeight ?? 0);
      rest = clamp(below + tallest + LIFT + Math.max(28, height * 0.05), height * 0.42, height * 0.64);
      const sag = radius - Math.sqrt(radius ** 2 - (width / 2) ** 2);
      start = -sag - (radius / LOOK_WHEEL.tip) * (LOOK_WHEEL.tip - LOOK_WHEEL.root) - 8;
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

    /** Navy everywhere outside the wheel, then the traits' teeth in orange. */
    const drawWheel = (x: number, y: number, turn: number, shown: number) => {
      const unit = radius / LOOK_WHEEL.tip;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalCompositeOperation = "source-over";
      context.fillStyle = paint.deep;
      context.fillRect(0, 0, board.width, board.height);
      // Light from behind the wheel: a blue haze over its crest, a thin light-blue edge along the teeth, and the corners
      // falling away into the deep. The canvas is in device pixels here, so every length is scaled by the ratio.
      const [cx, crest, wheel] = [x * ratio, (y - radius) * ratio, y * ratio];
      const reach = Math.max(width, height) * ratio;
      const haze = context.createRadialGradient(cx, crest, 0, cx, crest, reach * 0.72);
      haze.addColorStop(0, tint(paint.blue, 0.5));
      haze.addColorStop(0.4, tint(paint.blue, 0.16));
      haze.addColorStop(1, tint(paint.blue, 0));
      context.fillStyle = haze;
      context.fillRect(0, 0, board.width, board.height);
      const edge = context.createRadialGradient(cx, wheel, radius * 0.98 * ratio, cx, wheel, (radius + Math.max(56, height * 0.1)) * ratio);
      edge.addColorStop(0, tint(paint.light, 0.24));
      edge.addColorStop(0.3, tint(paint.light, 0.07));
      edge.addColorStop(1, tint(paint.light, 0));
      context.fillStyle = edge;
      context.fillRect(0, 0, board.width, board.height);
      const fall = context.createRadialGradient(cx, crest, reach * 0.3, cx, crest, reach * 0.95);
      fall.addColorStop(0, tint(paint.deep, 0));
      fall.addColorStop(1, "rgb(3 6 20 / 0.7)");
      context.fillStyle = fall;
      context.fillRect(0, 0, board.width, board.height);
      const place = (angle: number) => {
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.translate(x, y);
        context.rotate(angle);
        context.scale(unit, unit);
      };
      // Tooth 0 points straight up when the wheel is at rest on the first trait.
      const up = -Math.PI / 2 + (turn * Math.PI) / 180;
      // Cut the wheel out of all of that; the cut needs an opaque fill.
      context.globalCompositeOperation = "destination-out";
      context.fillStyle = paint.deep;
      place(up);
      context.fill(rim);
      context.globalCompositeOperation = "source-over";
      context.fillStyle = paint.orange;
      context.globalAlpha = shown;
      rows.forEach((_, index) => {
        context.save();
        place(up + (index * SPACING * Math.PI) / 180);
        context.clip(slice);
        context.fill(rim);
        context.restore();
      });
      context.globalAlpha = 1;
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
      // Trait 0 rolls up while the wheel rises; trait n is at the top when position is n + 1.
      const turned = position - 1 + Math.min(0, at) + Math.max(0, at - last);
      const top = mix(start, rest, close);
      const [x, y] = [width / 2, top + radius];

      // Where the photo lies when it covers the stage, then where it settles with the people inside the rim.
      const cover = Math.max(width / PHOTO.width, height / PHOTO.height);
      const [shownWide, shownTall] = [PHOTO.width * cover, PHOTO.height * cover];
      const band = height - rest;
      const zoomTo = Math.max((band * 0.86) / (PHOTO.tall * shownTall), width / shownWide, (band + 12) / shownTall);
      const leftTo = clamp(width / 2 - PHOTO.faces * shownWide * zoomTo, width - shownWide * zoomTo, 0);
      // Centre the group in the rim, unless that would put the back row's heads under the teeth.
      const roots = rest + (radius / LOOK_WHEEL.tip) * (LOOK_WHEEL.tip - LOOK_WHEEL.root) + 10;
      const centred = Math.max(rest + band * 0.56 - PHOTO.line * shownTall * zoomTo, roots - PHOTO.heads * shownTall * zoomTo);
      const topTo = clamp(centred, height - shownTall * zoomTo, rest - 4);
      const zoom = mix(1, zoomTo, close);
      const left = mix((width - shownWide) / 2, leftTo, close);
      const above = mix((height - shownTall) * PHOTO.positionY, topTo, close);
      image.style.width = `${shownWide.toFixed(1)}px`;
      image.style.height = `${shownTall.toFixed(1)}px`;
      image.style.transform = `translate(${left.toFixed(1)}px, ${above.toFixed(1)}px) scale(${zoom.toFixed(4)})`;
      view.style.setProperty("--close", close.toFixed(4));

      // The traits and their teeth arrive once the wheel has cleared the heading.
      const show = clamp((close - 0.7) / 0.3);
      drawWheel(x, y, -turned * SPACING, show);
      rows.forEach((row, index) => {
        const away = index - turned;
        row.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(away * SPACING).toFixed(3)}deg) translate(-50%, calc(-100% - ${(radius + LIFT).toFixed(1)}px))`;
        row.style.opacity = (show * clamp(1 - Math.abs(away) * 1.25)).toFixed(3);
      });

      // Nothing runs once the page is still.
      if (near && !settled) { then = now; frame = requestAnimationFrame(update); } else then = 0;
    };
    const wake = () => { if (near && !frame && query.matches) frame = requestAnimationFrame(update); };
    const resize = () => {
      if (!query.matches) {
        Object.assign(image.style, { transform: "", width: "100%", height: "100%" });
        rows.forEach(row => Object.assign(row.style, { transform: "", opacity: "" }));
        return;
      }
      measure();
      at = Number.NaN;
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
          <div ref={head} className="rush-look-head">
            <h2 id="look-title" className="rush-display">What We <span>Look For</span></h2>
            <div className="rush-look-intro">
              <LogoGears />
              <p>Every round of rush comes back to the same four things. None of them takes consulting experience.</p>
            </div>
          </div>
          <ol ref={list} className="rush-look-traits" role="list">
            {traits.map(([title, copy]) => (
              <li key={title}>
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
