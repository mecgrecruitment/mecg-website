// Two bursts for an offer or advancement. A fixed seed keeps replay and
// projector timing consistent, independent of the margin.
function makeConfetti(count: number) {
  let seed = 7331;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  return Array.from({ length: count }, (_, index) => {
    const side = index % 2 ? -1 : 1;
    const second = index % 4 >= 2;
    const ribbon = index % 21 === 0;
    return {
      ribbon,
      side,
      color: index % 5,
      // First the raised seal, then the two shoulders of the opening pocket.
      start: second ? 0.57 + random() * 0.22 : 0.28 + random() * 0.10,
      x: second ? 0.18 : 0,
      y: second ? 0.59 : 0.51,
      reach: second ? 0.165 + random() * 0.16 : 0.08 + random() * 0.426,
      lift: second ? 0.50 + random() * 0.60 : 0.04 + random() * 0.91,
      drag: 4.1 + random() * 1.2,
      fall: 0.76 + random() * 0.35,
      angle: random() * Math.PI * 2,
      spin: side * (5 + random() * 12),
      size: ribbon ? 0.8 + (index % 4) * 0.1 : 0.42 + random() * 0.85,
      length: 1.1 + random() * 1.6,
    };
  });
}

// Each half turn exposes the other face of a curled strip of foil.
function streamer(ctx: CanvasRenderingContext2D, face: CanvasGradient, back: string, curl: number) {
  for (let i = 0; i < 6; i++) {
    const w = (i % 2 ? -1 : 1) * (1 + 0.25 * Math.sin(i + curl));
    const y = (i - 3) * 1.5;
    ctx.fillStyle = i % 2 ? face : back;
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.bezierCurveTo(-w, y + 0.8, w, y + 0.7, w, y + 1.5);
    ctx.lineTo(w, y + 2.12);
    ctx.bezierCurveTo(w, y + 1.32, -w, y + 1.42, -w, y + 0.62);
    ctx.fill();
  }
}

// React detaches this ref on skip, navigation, motion reduction and completion.
// Use the card's existing CSS clock rather than running a second reveal timer.
export function playRevealConfetti(canvas: HTMLCanvasElement | null) {
  if (!canvas || typeof CSSAnimation === "undefined") return;
  const card = canvas.parentElement?.querySelector(".deck-ballot-reveal");
  const envelope = canvas.parentElement?.querySelector(".ballot-envelope");
  const clock = card?.getAnimations?.().find((a) => a instanceof CSSAnimation && a.animationName === "unfold-tally");
  const ctx = canvas.getContext("2d");
  if (!clock || !ctx || !envelope || !canvas.clientWidth || !canvas.clientHeight) return;

  const ink = getComputedStyle(envelope);
  const color = (name: string) => ink.getPropertyValue(name).trim();
  const foil = color("--envelope-foil");
  const glint = color("--envelope-glint");
  const orange = color("--color-mecg-orange");
  const blue = color("--envelope-light");
  const ice = color("--color-public-rule");
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(canvas.clientWidth * density);
  const height = Math.round(canvas.clientHeight * density);
  const pieces = makeConfetti(canvas.clientWidth < 420 ? 112 : 184);
  const unit = Math.min(width / 70, height / 48);
  canvas.width = width;
  canvas.height = height;

  // A narrow reflected stripe on the front, satin on the reverse. Reuse
  // the paints across the whole burst, including the twisted streamers.
  const palette = [[glint, orange], [ice, blue], [orange, foil], [blue, ice], [foil, orange]].map(([face, back]) => {
    const sheen = ctx.createLinearGradient(-0.7, 0, 0.7, 0.25);
    sheen.addColorStop(0, face);
    sheen.addColorStop(0.35, face);
    sheen.addColorStop(0.57, "white");
    sheen.addColorStop(1, face);
    return { sheen, back };
  });
  const sparkle = new Path2D("M0-1 Q.07-.1 .72 0 Q.07.1 0 1 Q-.07.1-.72 0 Q-.07-.1 0-1");
  let frame: number;
  let previous = -1;
  const draw = () => {
    if (clock.playState === "idle" || clock.playState === "finished") return;
    const time = Number(clock.currentTime) / 1000;
    frame = requestAnimationFrame(draw);
    if (time === previous || time < 0.28) return;
    previous = time;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    for (const p of pieces) {
      const age = time - p.start;
      if (age <= 0) continue;
      // Linear air drag damps the initial impulse. Gravity takes over as
      // the pieces flutter toward their terminal velocity.
      const travel = 1 - Math.exp(-p.drag * age);
      const angle = p.angle + age * p.spin;
      const x = 0.5 + p.side * (p.x + p.reach * travel) + 0.014 * travel * Math.sin(angle);
      const y = p.y - p.lift * travel + p.fall * age;
      // Feather the edges of the space behind the result card.
      const opacity = Math.min(1, age * 22, (1.87 - time) * 4, (1 - y) * 9, y * 15, (0.5 - Math.abs(x - 0.5)) * 34);
      if (opacity <= 0) continue;
      const size = unit * p.size;
      const tilt = p.ribbon ? p.side * (0.25 + 0.78 * (1 - travel)) + 0.36 * Math.sin(angle) : angle;
      const c = Math.cos(tilt) * size;
      const s = Math.sin(tilt) * size;
      ctx.setTransform(c, s, -s, c, x * width, y * height);
      ctx.globalAlpha = opacity;
      const { sheen, back } = palette[p.color];
      if (p.ribbon) {
        ctx.scale(1, Math.min(1, age * 7));
        streamer(ctx, sheen, back, angle);
      } else {
        const flip = Math.cos(angle * 1.54);
        ctx.fillStyle = flip < 0 ? back : sheen;
        ctx.fillRect(-flip / 2, -p.length / 2, flip, p.length);
        const shine = 1 - Math.abs(age - 0.19 - p.angle * 0.046) * 8;
        if (p.color === 0 && shine > 0) {
          ctx.scale(1.8 * shine, 1.8 * shine);
          ctx.fillStyle = "white";
          ctx.fill(sparkle);
        }
      }
    }
  };
  draw();
  return () => cancelAnimationFrame(frame);
}
