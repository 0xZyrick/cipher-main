// Table effects. Everything here draws on one fixed layer above the board and is awaited with promises,
// so the game can wait for the real end of every animation before the next move starts.
// Light comes from the top-left everywhere: shadows fall down and to the right.

export interface Box { x: number; y: number; w: number; h: number }
export const boxOf = (el: Element | null | undefined): Box | null => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const FRAMES = 15;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const raf = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function layer(): HTMLElement {
  let el = document.getElementById("table-fx");
  if (!el) {
    el = document.createElement("div");
    el.id = "table-fx";
    document.body.appendChild(el);
  }
  return el;
}
export function clearFx(): void {
  const el = document.getElementById("table-fx");
  if (el) el.innerHTML = "";
}

const anim = (el: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => el.animate(kf, { fill: "forwards", ...o }).finished.then(() => undefined);

/** A loose card lying on the table, at the exact place of a board tile. */
export function ghost(box: Box, image: string): HTMLDivElement {
  const g = document.createElement("div");
  g.className = "fx-card";
  g.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;background-image:url(${image})`;
  layer().appendChild(g);
  return g;
}

/** The big look at a fighting card beside the board: the enemy's on the left, yours on the right. */
export function sideCard(image: string, name: string, side: "left" | "right", board: Box): HTMLDivElement {
  let h = Math.max(150, Math.min(250, innerHeight * 0.29));
  let y = (innerHeight - h) / 2;
  const roomy = board.x >= h * 0.75 + 30;
  if (!roomy) {
    // narrow screens: smaller cards just under the board, so the fight stays in view
    h = Math.min(120, innerHeight * 0.17);
    y = Math.min(innerHeight - h - 26, board.y + board.h + 14);
  }
  const w = h * 0.75;
  const gap = roomy ? 18 : 12;
  const g = ghost({ x: side === "left" ? gap : innerWidth - gap - w, y, w, h }, image);
  g.classList.add("fx-side");
  const label = document.createElement("span");
  label.textContent = name;
  g.appendChild(label);
  void g.animate([{ opacity: 0, transform: `translateX(${side === "left" ? -40 : 40}px)` }, { opacity: 1, transform: "translateX(0)" }], { duration: 240, easing: "ease-out" });
  return g;
}

/** Slide a card to a new place: it lifts, travels, then settles with a small dust puff. */
export async function slide(g: HTMLElement, to: Box, o: { ms?: number; lift?: number; settle?: boolean } = {}): Promise<void> {
  const from = { x: parseFloat(g.style.left), y: parseFloat(g.style.top) };
  const dx = to.x - from.x, dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const ms = o.ms ?? Math.min(560, 260 + dist * 0.9);
  const lift = o.lift ?? 1.09;
  await anim(g, [
    { transform: "translate(0,0) scale(1)", filter: "drop-shadow(3px 5px 4px #000a)" },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 8}px) scale(${lift})`, filter: "drop-shadow(10px 18px 12px #0009)", offset: 0.5 },
    { transform: `translate(${dx}px,${dy}px) scale(1)`, filter: "drop-shadow(3px 5px 4px #000a)" },
  ], { duration: ms, easing: "cubic-bezier(.3,.7,.3,1)" });
  g.style.left = `${to.x}px`;
  g.style.top = `${to.y}px`;
  g.getAnimations().forEach((a) => a.cancel());
  g.style.transform = "";
  g.style.filter = "";
  if (o.settle !== false) {
    dust({ x: to.x, y: to.y, w: to.w, h: to.h }, 0.5);
    await anim(g, [{ transform: "scale(1.05)" }, { transform: "scale(0.985)" }, { transform: "scale(1)" }], { duration: 170 });
    g.getAnimations().forEach((a) => a.cancel());
  }
}

/** Turn a card over where it lies (big flip), optionally swelling a little so the face is easy to read. */
export async function flip(g: HTMLElement, image: string, o: { ms?: number; scale?: number } = {}): Promise<void> {
  const ms = o.ms ?? 460;
  const sc = o.scale ?? 1.12;
  await anim(g, [{ transform: "perspective(800px) rotateY(0) scale(1)" }, { transform: `perspective(800px) rotateY(90deg) scale(${sc})` }], { duration: ms / 2, easing: "ease-in" });
  g.style.backgroundImage = `url(${image})`;
  await anim(g, [{ transform: `perspective(800px) rotateY(-90deg) scale(${sc})` }, { transform: `perspective(800px) rotateY(0) scale(${sc})` }], { duration: ms / 2, easing: "ease-out" });
}
export async function scaleTo(g: HTMLElement, s: number, ms = 200): Promise<void> {
  await anim(g, [{ transform: `scale(${s})` }], { duration: ms, easing: "ease-out" });
}

/** Soft dust where a card lands. */
export function dust(b: Box, power = 1): void {
  smokeAt({ x: b.x, y: b.y + b.h * 0.7, w: b.w, h: b.h * 0.3 }, { count: Math.round(6 * power), size: 0.5, life: 520, color: [190, 170, 140], alpha: 0.35, rise: 8 });
}

/** A pulsing ring on a tile, shown while the other side is about to act from there. Returns the cleanup. */
export function pulseRing(b: Box, tone: "foe" | "mine" = "foe"): () => void {
  const el = document.createElement("div");
  el.className = `fx-ring ${tone}`;
  el.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
  layer().appendChild(el);
  return () => el.remove();
}

/** Brackets closing on the tile that is about to be attacked. Returns the cleanup. */
export function crosshair(b: Box): () => void {
  const el = document.createElement("div");
  el.className = "fx-cross";
  el.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
  layer().appendChild(el);
  return () => el.remove();
}

// ---------- the destruction: crack, blow up, smoke, scatter ----------
interface Pt { x: number; y: number }
function perimeter(): Pt[] {
  return [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 100, y: 100 }, { x: 50, y: 100 }, { x: 0, y: 100 }, { x: 0, y: 50 }].map((p) => ({
    x: p.x === 0 || p.x === 100 ? p.x : p.x + rnd(-14, 14),
    y: p.y === 0 || p.y === 100 ? p.y : p.y + rnd(-14, 14),
  }));
}

function crackSvg(g: HTMLElement, c: Pt, pts: Pt[]): SVGSVGElement[] {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "fx-crack");
  const paths: SVGPathElement[] = [];
  pts.forEach((p) => {
    // a jagged line from the impact point out to the edge
    const n = 4;
    let d = `M${c.x} ${c.y}`;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      d += ` L${c.x + (p.x - c.x) * t + (i < n ? rnd(-5, 5) : 0)} ${c.y + (p.y - c.y) * t + (i < n ? rnd(-5, 5) : 0)}`;
    }
    for (const [w, col] of [[2.6, "#1a0d05"], [1.1, "#f3e3b6"]] as const) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", col);
      path.setAttribute("stroke-width", String(w));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      path.setAttribute("pathLength", "1");
      path.style.strokeDasharray = "1";
      path.style.strokeDashoffset = "1";
      svg.appendChild(path);
      paths.push(path);
    }
  });
  g.appendChild(svg);
  return [svg, ...([] as SVGSVGElement[])].concat(paths as unknown as SVGSVGElement[]);
}

/** Play the explosion sprite once, on a card, and resolve after its last frame. */
export function boomAt(b: Box, o: { size?: number; frameMs?: number } = {}): Promise<void> {
  const size = o.size ?? 2;
  const frameMs = o.frameMs ?? 80;
  const el = document.createElement("div");
  const w = b.w * size, h = (w * 150) / 190;
  // the blob sits left of centre in the artwork, so shift it by 26% of the frame width
  el.className = "fx-boom";
  el.style.cssText = `left:${b.x + b.w / 2 - w * 0.24}px;top:${b.y + b.h / 2 - h / 2}px;width:${w}px;height:${h}px;`;
  layer().appendChild(el);
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = (now: number) => {
      const f = Math.floor((now - t0) / frameMs);
      if (f >= FRAMES) {
        el.remove();
        resolve();
        return;
      }
      el.style.backgroundPosition = `${(f % 5) * 25}% ${Math.floor(f / 5) * 50}%`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * A card is destroyed where it lies: it cracks, the crack lights up and it blows apart,
 * smoke rolls up, and the shards scatter across the table and fade.
 * `blast` sizes the explosion; `fire:false` makes it a quiet defusing instead.
 */
export async function destroy(g: HTMLElement, o: { blast?: number; fire?: boolean } = {}): Promise<void> {
  const blast = o.blast ?? 2;
  const fire = o.fire !== false;
  const box: Box = { x: parseFloat(g.style.left), y: parseFloat(g.style.top), w: parseFloat(g.style.width), h: parseFloat(g.style.height) };
  const image = g.style.backgroundImage;
  const c: Pt = { x: rnd(38, 62), y: rnd(38, 62) };
  const pts = perimeter();

  // 1. crack: lines run out from the point of impact; the card shudders
  const cracks = crackSvg(g, c, pts).slice(1) as unknown as SVGPathElement[];
  const shake = g.animate([{ translate: "0 0" }, { translate: "-2px 1px" }, { translate: "2px -1px" }, { translate: "-1px -1px" }, { translate: "0 0" }], { duration: 360, iterations: 1 });
  await Promise.all(cracks.map((p, i) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: (i % 3) * 25, fill: "forwards", easing: "ease-out" }).finished));
  await shake.finished.catch(() => undefined);
  // the crack glows hot just before the blast
  g.style.filter = "brightness(1.7) saturate(1.3)";
  await wait(90);

  // 2. blow up: sprite on the card, flash, shards leave, the whole card is gone
  const fireDone = fire ? boomAt(box, { size: blast, frameMs: 78 }) : Promise.resolve();
  const flash = document.createElement("div");
  flash.className = "fx-flash";
  flash.style.cssText = `left:${box.x - box.w}px;top:${box.y - box.h * 0.6}px;width:${box.w * 3}px;height:${box.h * 2.2}px`;
  layer().appendChild(flash);
  void flash.animate([{ opacity: fire ? 0.9 : 0.35 }, { opacity: 0 }], { duration: 380, fill: "forwards" }).finished.then(() => flash.remove());

  const shardDone: Promise<void>[] = [];
  const ring = [...pts, pts[0]];
  for (let i = 0; i < pts.length; i++) {
    const a = ring[i], b = ring[i + 1];
    const poly = `polygon(${c.x}% ${c.y}%, ${a.x}% ${a.y}%, ${b.x}% ${b.y}%)`;
    const s = document.createElement("div");
    s.className = "fx-card fx-shard";
    s.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;background-image:${image};clip-path:${poly}`;
    layer().appendChild(s);
    const mid = { x: (c.x + a.x + b.x) / 3 - 50, y: (c.y + a.y + b.y) / 3 - 50 };
    const len = Math.hypot(mid.x, mid.y) || 1;
    const dist = (fire ? rnd(1.1, 2.6) : rnd(0.4, 1)) * box.w;
    const dx = (mid.x / len) * dist + rnd(-10, 10), dy = (mid.y / len) * dist + rnd(-10, 10) + box.h * 0.25;
    const rot = rnd(-200, 200);
    shardDone.push(
      s.animate(
        [
          { transform: "translate(0,0) rotate(0) scale(1)", opacity: 1, filter: "brightness(1.6)" },
          { transform: `translate(${dx * 0.7}px,${dy * 0.6 - box.h * 0.4}px) rotate(${rot * 0.6}deg) scale(1.02)`, opacity: 1, filter: "brightness(0.8)", offset: 0.35 },
          { transform: `translate(${dx}px,${dy}px) rotate(${rot}deg) scale(0.92)`, opacity: 0.0, filter: "brightness(0.35) sepia(0.6)" },
        ],
        { duration: rnd(900, 1350), delay: rnd(0, 90), easing: "cubic-bezier(.2,.7,.35,1)", fill: "forwards" },
      ).finished.then(() => s.remove()),
    );
  }
  g.remove();
  scorch(box);

  // 3. smoke: rolls up out of the blast and drifts
  const smokeDone = smokeAt({ x: box.x - box.w * 0.1, y: box.y, w: box.w * 1.2, h: box.h }, { count: fire ? 26 : 12, size: fire ? 1.15 : 0.8, life: fire ? 1500 : 1000, color: [70, 62, 56], alpha: 0.55, rise: fire ? 46 : 26, delay: 200 });
  void smokeDone; // smoke keeps rolling on its own; the game only waits for the blast and the shards
  await Promise.all([fireDone, ...shardDone]);
}

/** A dark mark on the table where a card burned. */
export function scorch(b: Box): void {
  const el = document.createElement("div");
  el.className = "fx-scorch";
  el.style.cssText = `left:${b.x - b.w * 0.25}px;top:${b.y - b.h * 0.05}px;width:${b.w * 1.5}px;height:${b.h * 1.1}px`;
  layer().appendChild(el);
  void el.animate([{ opacity: 0, transform: "scale(0.6)" }, { opacity: 0.85, transform: "scale(1)", offset: 0.15 }, { opacity: 0.6, offset: 0.6 }, { opacity: 0 }], { duration: 3200, fill: "forwards" }).finished.then(() => el.remove());
}

// ---------- smoke: one shared canvas, running only while there is something to draw ----------
interface Puff { x: number; y: number; vx: number; vy: number; r: number; g: number; life: number; age: number; col: number[]; a: number; delay: number; batch: { left: number; resolve: () => void } }
let canvas: HTMLCanvasElement | null = null;
let puffs: Puff[] = [];
let running = false;

function ensureCanvas(): HTMLCanvasElement {
  if (!canvas || !canvas.isConnected) {
    canvas = document.createElement("canvas");
    canvas.className = "fx-smoke";
    layer().appendChild(canvas);
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(innerWidth * dpr)) {
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
  }
  return canvas;
}

export function smokeAt(b: Box, o: { count: number; size: number; life: number; color: number[]; alpha: number; rise: number; delay?: number }): Promise<void> {
  ensureCanvas();
  return new Promise<void>((resolve) => {
    const batch = { left: o.count, resolve };
    for (let i = 0; i < o.count; i++) {
      puffs.push({
        x: b.x + rnd(0.15, 0.85) * b.w,
        y: b.y + rnd(0.3, 0.95) * b.h,
        vx: rnd(-0.18, 0.28) * (b.w / 60),
        vy: -rnd(0.35, 1) * (o.rise / 40),
        r: rnd(0.22, 0.42) * b.w * o.size,
        g: rnd(0.5, 1.1),
        life: o.life * rnd(0.7, 1.15),
        age: 0,
        col: o.color,
        a: o.alpha * rnd(0.6, 1),
        delay: (o.delay ?? 0) + rnd(0, 260),
        batch,
      });
    }
    if (!running) {
      running = true;
      requestAnimationFrame(loop);
    }
  });
}

let lastT = 0;
function loop(now: number) {
  const cv = ensureCanvas();
  const ctx = cv.getContext("2d")!;
  const dt = lastT ? Math.min(now - lastT, 50) : 16;
  lastT = now;
  const dpr = cv.width / innerWidth;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (const p of puffs) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.age += dt;
    const t = Math.min(p.age / p.life, 1);
    p.x += p.vx * (dt / 16);
    p.y += p.vy * (dt / 16);
    p.vx *= 0.995;
    const r = p.r * (0.6 + t * p.g * 1.4);
    const a = p.a * Math.sin(Math.min(t * 3, 1) * Math.PI * 0.5) * (1 - t) ** 1.4;
    const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    gr.addColorStop(0, `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${a})`);
    gr.addColorStop(0.6, `rgba(${p.col[0]},${p.col[1]},${p.col[2]},${a * 0.5})`);
    gr.addColorStop(1, `rgba(${p.col[0]},${p.col[1]},${p.col[2]},0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const done = puffs.filter((p) => p.delay <= 0 && p.age >= p.life);
  done.forEach((p) => { if (--p.batch.left === 0) p.batch.resolve(); });
  puffs = puffs.filter((p) => !(p.delay <= 0 && p.age >= p.life));
  if (puffs.length) requestAnimationFrame(loop);
  else {
    running = false;
    lastT = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
}

/** A small paper tag with the verdict, stamped onto the table above the two cards. */
export function verdict(msg: string, a: Box, b: Box): { remove: () => Promise<void> } {
  const el = document.createElement("div");
  el.className = "fx-verdict";
  el.textContent = msg;
  layer().appendChild(el);
  const cx = (Math.min(a.x, b.x) + Math.max(a.x + a.w, b.x + b.w)) / 2;
  const top = Math.min(a.y, b.y);
  const w = el.offsetWidth;
  el.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, cx - w / 2))}px`;
  el.style.top = `${Math.max(48, top - el.offsetHeight - 10)}px`;
  void el.animate([{ opacity: 0, transform: "rotate(-3deg) scale(1.8)" }, { opacity: 1, transform: "rotate(-3deg) scale(0.96)", offset: 0.6 }, { opacity: 1, transform: "rotate(-3deg) scale(1)" }], { duration: 300, fill: "forwards", easing: "ease-out" });
  return { remove: () => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" }).finished.then(() => el.remove()) };
}

// ---------- the clash stage: both cards rise out of the board and meet in the centre ----------
const SHIELD_FILL: Record<string, string> = { mine: "linear-gradient(160deg,#5aa8ff,#143a86)", foe: "linear-gradient(160deg,#b45cff,#35125f)" };

/** Where the two fighters stand on the stage: attacker on the left, defender on the right, centred on the screen. */
export function stageLayout(): { a: Box; d: Box; vs: Box; capY: number } {
  const w = Math.max(88, Math.min(230, innerWidth * 0.4, innerHeight * 0.36 * 0.75));
  const h = w / 0.75;
  const gap = Math.max(14, w * 0.3);
  const cx = innerWidth / 2;
  const y = Math.max(54, innerHeight * 0.45 - h / 2);
  return {
    a: { x: cx - gap / 2 - w, y, w, h },
    d: { x: cx + gap / 2, y, w, h },
    vs: { x: cx - w * 0.3, y: y + h / 2 - w * 0.3, w: w * 0.6, h: w * 0.6 },
    capY: Math.min(innerHeight - 64, y + h + Math.max(26, w * 0.2)),
  };
}

/** The table goes dark around the stage. */
export function dimIn(): { out: () => Promise<void> } {
  const el = document.createElement("div");
  el.className = "fx-dim";
  layer().appendChild(el);
  void el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, fill: "forwards", easing: "ease-out" });
  return { out: () => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished.then(() => el.remove()) };
}

/** Move and resize a loose card to a new box (the stage, or back to its square). It lifts on the way. */
export async function fly(g: HTMLElement, to: Box, ms = 300): Promise<void> {
  const f = { x: parseFloat(g.style.left), y: parseFloat(g.style.top), w: parseFloat(g.style.width), h: parseFloat(g.style.height) };
  g.style.transformOrigin = "0 0";
  await anim(g, [
    { transform: "translate(0,0) scale(1,1)", filter: "drop-shadow(3px 5px 4px #000a)" },
    { transform: `translate(${(to.x - f.x) * 0.5}px,${(to.y - f.y) * 0.5 - 14}px) scale(${1 + (to.w / f.w - 1) * 0.5},${1 + (to.h / f.h - 1) * 0.5})`, filter: "drop-shadow(10px 18px 12px #0009)", offset: 0.5 },
    { transform: `translate(${to.x - f.x}px,${to.y - f.y}px) scale(${to.w / f.w},${to.h / f.h})`, filter: "drop-shadow(3px 5px 4px #000a)" },
  ], { duration: ms, easing: "cubic-bezier(.3,.7,.3,1)" });
  g.getAnimations().forEach((a) => a.cancel());
  g.style.left = `${to.x}px`;
  g.style.top = `${to.y}px`;
  g.style.width = `${to.w}px`;
  g.style.height = `${to.h}px`;
  g.style.transform = "";
  g.style.transformOrigin = "";
  g.style.filter = "";
}

/** The gold VS between the two fighters. */
export function vsEmblem(b: Box): { remove: () => void } {
  const el = document.createElement("div");
  el.className = "fx-vs";
  el.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;font-size:${Math.round(b.w * 0.62)}px`;
  el.innerHTML = "<i></i><b>VS</b>";
  layer().appendChild(el);
  void el.animate([{ opacity: 0, transform: "scale(2.2) rotate(-8deg)" }, { opacity: 1, transform: "scale(0.94) rotate(0)", offset: 0.65 }, { opacity: 1, transform: "scale(1)" }], { duration: 300, fill: "forwards", easing: "ease-out" });
  return { remove: () => void el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" }).finished.then(() => el.remove()) };
}

/** A rank shield on the corner of a stage card. It lands with a small impact. */
export function rankShield(g: HTMLElement, text: string, tone: "mine" | "foe", animate = true): HTMLElement {
  const w = parseFloat(g.style.width);
  const el = document.createElement("span");
  el.className = "fx-shield";
  el.textContent = text;
  el.style.background = SHIELD_FILL[tone];
  el.style.fontSize = `${Math.round(w * (text.length > 1 ? 0.15 : 0.21))}px`;
  g.appendChild(el);
  if (animate) void el.animate([{ opacity: 0, transform: "scale(2.6)" }, { opacity: 1, transform: "scale(0.9)", offset: 0.62 }, { opacity: 1, transform: "scale(1)" }], { duration: 280, easing: "ease-out" });
  return el;
}

/** The one-line caption under the stage: what is happening, then what it was. */
export function caption(y: number, text: string): { set: (t: string) => void; remove: () => Promise<void> } {
  const el = document.createElement("div");
  el.className = "fx-cap";
  el.textContent = text;
  el.style.top = `${y}px`;
  layer().appendChild(el);
  void el.animate([{ opacity: 0, transform: "translate(-50%, 8px)" }, { opacity: 1, transform: "translate(-50%, 0)" }], { duration: 220, fill: "forwards", easing: "ease-out" });
  return {
    set: (t) => {
      el.textContent = t;
      void el.animate([{ transform: "translate(-50%, 0) scale(1.12)" }, { transform: "translate(-50%, 0) scale(1)" }], { duration: 200, easing: "ease-out" });
    },
    remove: () => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }).finished.then(() => el.remove()),
  };
}

export const nextFrame = raf;
export { wait };
