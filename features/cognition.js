/* Cognition module: short game-style tasks, one per cognitive domain, modelled on the domains of NASA's Cognition
   battery (Basner et al. 2015). Each result is stored as numbers only (S.cog: { day, t, v, ... }), and compared with the
   astronaut's own baseline (features/baseline.js), never with population norms.

   Task               Domain                      Cognition-battery analogue        Score (v)                       Better
   pvt (existing)     psychomotor vigilance       Psychomotor Vigilance Test        median reaction time, ms        lower
   memory (existing)  visual working memory       Visual Object Learning (loosely)  sequence span                   higher
   nback              working memory              Fractal 2-Back                    accuracy %                      higher
   attention          attention / interference    Digit Symbol / Abstract Matching  inverse efficiency, ms          lower
   spatial            spatial orientation         Line Orientation Test             correct per minute              higher
   risk               risk decision-making        Balloon Analog Risk Test          adjusted pumps                  any change
   emotion            emotion recognition         Emotion Recognition Test          correct per minute              higher
   reasoning          abstract reasoning          Matrix Reasoning Test             correct per minute              higher
   tracking           fine motor (continuous)     (manual tracking)                 mean distance, % of width       lower
   tapping            fine motor (aimed)          Motor Praxis                      ms per hit, misses penalised    lower

   Coins are given for taking part (the first time each task is done that day), never for the score. */
import { L } from "./i18n.js";
import { drift, LEVEL_NAME } from "./baseline.js";

const A = () => window.NABU_APP;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r1 = (x) => Math.round(x * 10) / 10;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const COG_COIN = 10;

/* ───────── tasks: render(box, finish) returns a cleanup function; finish({ v, ...numbers }) ───────── */
function nback(box, finish) {
  const SYM = ["◆", "●", "▲", "■", "★", "✚"], N = 22, seq = [];
  for (let i = 0; i < N; i++) seq.push(i >= 2 && Math.random() < 0.33 ? seq[i - 2] : pick(SYM));
  let i = -1, pressed = false, hits = 0, fa = 0, miss = 0, cr = 0; const timers = [];
  box.innerHTML = `<div class="nf-arena" tabindex="0"><div class="nf-stim" aria-live="polite"></div><div class="nf-prog"></div></div>
    <div class="nf-btns"><button class="primary nf-big" data-k="match">${L("Same as 2 back")} <kbd>Space</kbd></button></div>`;
  const stim = box.querySelector(".nf-stim"), prog = box.querySelector(".nf-prog");
  const score = () => { if (i < 2) return; const target = seq[i] === seq[i - 2]; if (target) pressed ? hits++ : miss++; else pressed ? fa++ : cr++; };
  const step = () => {
    score(); i++; pressed = false;
    if (i >= N) { const n = N - 2; return finish({ v: Math.round(100 * (hits + cr) / n), hits, falseAlarms: fa, misses: miss }); }
    stim.textContent = seq[i]; stim.classList.remove("dim"); prog.textContent = `${i + 1} / ${N}`;
    timers.push(setTimeout(() => stim.classList.add("dim"), 600), setTimeout(step, 1900));
  };
  const press = () => { if (i >= 2 && !pressed) { pressed = true; stim.classList.add("pressed"); setTimeout(() => stim.classList.remove("pressed"), 150); } };
  box.querySelector("[data-k=match]").onclick = press;
  const key = (e) => { if (e.code === "Space") { e.preventDefault(); press(); } };
  addEventListener("keydown", key); timers.push(setTimeout(step, 600));
  return () => { timers.forEach(clearTimeout); removeEventListener("keydown", key); };
}

function attention(box, finish) {
  const N = 24, trials = shuffle(Array.from({ length: N }, (_, k) => ({ dir: k % 2 ? "<" : ">", cong: k % 4 < 2 })));
  let k = -1, shown = 0; const rts = { c: [], i: [] }; let correct = 0; const timers = [];
  box.innerHTML = `<div class="nf-arena"><div class="nf-stim mono nf-arrows" aria-live="polite"></div><div class="nf-prog"></div></div>
    <p class="muted small">${L("Which way does the middle arrow point? Ignore the others.")}</p>
    <div class="nf-btns"><button class="secondary nf-big" data-k="<">◀ ${L("Left")} <kbd>←</kbd></button><button class="secondary nf-big" data-k=">">${L("Right")} ▶ <kbd>→</kbd></button></div>`;
  const stim = box.querySelector(".nf-stim"), prog = box.querySelector(".nf-prog");
  const next = () => {
    k++; if (k >= N) {
      const all = [...rts.c, ...rts.i], acc = correct / N, rt = median(all) || 1500;
      return finish({ v: Math.round(rt / Math.max(acc, 0.1)), accuracy: Math.round(acc * 100), rt: Math.round(rt), interference: Math.round((median(rts.i) || rt) - (median(rts.c) || rt)) });
    }
    const t = trials[k], o = t.cong ? t.dir : t.dir === ">" ? "<" : ">";
    stim.textContent = ""; prog.textContent = `${k + 1} / ${N}`;
    timers.push(setTimeout(() => { stim.textContent = `${o}${o}${t.dir}${o}${o}`; shown = performance.now(); }, 400 + Math.random() * 500));
  };
  const answer = (d) => {
    if (!shown || k >= N) return; const t = trials[k], rt = performance.now() - shown; shown = 0;
    if (d === t.dir) { correct++; (t.cong ? rts.c : rts.i).push(rt); stim.classList.add("ok"); } else stim.classList.add("bad");
    setTimeout(() => stim.classList.remove("ok", "bad"), 180); next();
  };
  box.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => answer(b.dataset.k)));
  const key = (e) => { if (e.key === "ArrowLeft") { e.preventDefault(); answer("<"); } if (e.key === "ArrowRight") { e.preventDefault(); answer(">"); } };
  addEventListener("keydown", key); next();
  return () => { timers.forEach(clearTimeout); removeEventListener("keydown", key); };
}

// a little ship made of grid cells; rotated copies are "same", mirrored ones are not
const SHAPES = [[[0, 0], [1, 0], [2, 0], [2, 1], [0, 1], [0, 2]], [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [1, 1]], [[1, 0], [1, 1], [0, 1], [1, 2], [2, 2], [0, 0]]];
function shapeSVG(cells, rot, mirror, cls = "") {
  const pts = cells.map(([x, y]) => { let px = mirror ? 2 - x : x, py = y; for (let r = 0; r < rot; r++) [px, py] = [2 - py, px]; return [px, py]; });
  return `<svg class="nf-shape ${cls}" viewBox="-0.2 -0.2 3.4 3.4" aria-hidden="true">${pts.map(([x, y], j) => `<rect x="${x}" y="${y}" width="0.94" height="0.94" rx="0.15" class="${j === 0 ? "nose" : ""}"/>`).join("")}</svg>`;
}
function spatial(box, finish) {
  const N = 12; let k = -1, correct = 0, cur = null; const t0 = performance.now(), rts = [];
  box.innerHTML = `<div class="nf-arena nf-pair"></div><div class="nf-prog"></div>
    <p class="muted small">${L("Is the right ship the same ship turned around, or its mirror image?")}</p>
    <div class="nf-btns"><button class="secondary nf-big" data-k="same">${L("Same, turned")} <kbd>S</kbd></button><button class="secondary nf-big" data-k="mirror">${L("Mirror")} <kbd>M</kbd></button></div>`;
  const arena = box.querySelector(".nf-arena"), prog = box.querySelector(".nf-prog");
  const next = () => {
    k++; if (k >= N) { const min = (performance.now() - t0) / 60000; return finish({ v: r1(correct / min), accuracy: Math.round(100 * correct / N), rt: Math.round(median(rts)) }); }
    const s = pick(SHAPES), mirror = Math.random() < 0.5, rot = 1 + Math.floor(Math.random() * 3);
    cur = { mirror, at: performance.now() };
    arena.innerHTML = shapeSVG(s, 0, false) + shapeSVG(s, rot, mirror); prog.textContent = `${k + 1} / ${N}`;
  };
  const answer = (a) => { if (!cur) return; rts.push(performance.now() - cur.at); if ((a === "mirror") === cur.mirror) correct++; cur = null; next(); };
  box.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => answer(b.dataset.k)));
  const key = (e) => { if (e.key === "s" || e.key === "S") answer("same"); if (e.key === "m" || e.key === "M") answer("mirror"); };
  addEventListener("keydown", key); next();
  return () => removeEventListener("keydown", key);
}

function risk(box, finish) {
  const N = 10; let k = 0, pumps = 0, burstAt = 0, bank = 0; const kept = []; let bursts = 0;
  box.innerHTML = `<div class="nf-arena nf-tank"><div class="nf-gauge"><i></i></div><div class="nf-stim"></div><div class="nf-prog"></div></div>
    <p class="muted small">${L("Each pump adds 1 point to the tank. Store the points before the tank bursts: a burst loses that tank's points. Each tank bursts at a different, random point.")}</p>
    <div class="nf-btns"><button class="secondary nf-big" data-k="pump">${L("Pump")} <kbd>P</kbd></button><button class="primary nf-big" data-k="store">${L("Store")} <kbd>Enter</kbd></button></div>`;
  const g = box.querySelector(".nf-gauge i"), stim = box.querySelector(".nf-stim"), prog = box.querySelector(".nf-prog");
  const paint = () => { g.style.height = Math.min(100, pumps * 3.1) + "%"; stim.textContent = `${pumps}`; prog.textContent = `${L("Tank")} ${k + 1} / ${N} · ${L("stored")} ${bank}`; };
  const fresh = () => { pumps = 0; burstAt = 1 + Math.floor(Math.random() * 32); paint(); };
  const end = () => { k++; if (k >= N) return finish({ v: r1(kept.length ? kept.reduce((a, b) => a + b, 0) / kept.length : 0), bursts, points: bank }); fresh(); };
  const pump = () => { if (k >= N || pumps < 0) return; pumps++; if (pumps >= burstAt) { bursts++; stim.textContent = "💥"; g.style.height = "0"; setTimeout(end, 650); pumps = -999; return; } paint(); };
  const store = () => { if (k >= N || pumps < 0) return; kept.push(pumps); bank += pumps; end(); };
  box.querySelector("[data-k=pump]").onclick = pump; box.querySelector("[data-k=store]").onclick = store;
  const key = (e) => { if (e.key === "p" || e.key === "P") pump(); if (e.key === "Enter") { e.preventDefault(); store(); } };
  addEventListener("keydown", key); fresh();
  return () => removeEventListener("keydown", key);
}

// simple drawn faces: brows, eyes and mouth change with the emotion and its strength
const EMO = { happy: ["Happy"], sad: ["Sad"], angry: ["Angry"], afraid: ["Afraid"], surprised: ["Surprised"], neutral: ["Neutral"] };
function faceSVG(e, s) {
  const m = { happy: `M35 66 Q50 ${66 + 14 * s} 65 66`, sad: `M35 ${70 + 4 * s} Q50 ${70 - 10 * s} 65 ${70 + 4 * s}`, angry: `M37 70 Q50 ${70 - 5 * s} 63 70`, afraid: `M38 70 Q50 ${64 + 2 * s} 62 70`, surprised: "", neutral: "M37 69 L63 69" }[e];
  const brow = { happy: [0, 0], sad: [-8 * s, 0], angry: [9 * s, 2], afraid: [-9 * s, -4 * s], surprised: [0, -7 * s], neutral: [0, 0] }[e];
  const eyeR = e === "surprised" || e === "afraid" ? 4 + 2.5 * s : e === "angry" ? 3 : 3.6;
  return `<svg class="nf-face" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="skin"/>
    <line x1="30" y1="${36 + brow[1] - brow[0] / 2}" x2="44" y2="${36 + brow[1] + brow[0] / 2}" class="ln"/><line x1="56" y1="${36 + brow[1] + brow[0] / 2}" x2="70" y2="${36 + brow[1] - brow[0] / 2}" class="ln"/>
    <circle cx="37" cy="46" r="${eyeR}" class="eye"/><circle cx="63" cy="46" r="${eyeR}" class="eye"/>
    ${e === "surprised" ? `<ellipse cx="50" cy="70" rx="${5 + 3 * s}" ry="${6 + 5 * s}" class="mouth"/>` : `<path d="${m}" class="ln"/>`}</svg>`;
}
function emotion(box, finish) {
  const N = 12, keys = Object.keys(EMO); let k = -1, correct = 0, cur = null; const t0 = performance.now();
  box.innerHTML = `<div class="nf-arena nf-facebox"></div><div class="nf-prog"></div><div class="nf-opts"></div>`;
  const arena = box.querySelector(".nf-arena"), opts = box.querySelector(".nf-opts"), prog = box.querySelector(".nf-prog");
  const next = () => {
    k++; if (k >= N) { const min = (performance.now() - t0) / 60000; return finish({ v: r1(correct / min), accuracy: Math.round(100 * correct / N) }); }
    const e = pick(keys), s = 0.45 + Math.random() * 0.55; cur = e;
    arena.innerHTML = faceSVG(e, s); prog.textContent = `${k + 1} / ${N}`;
    const choices = shuffle([e, ...shuffle(keys.filter((x) => x !== e)).slice(0, 3)]);
    opts.innerHTML = choices.map((c, j) => `<button class="secondary" data-e="${c}">${L(...EMO[c])} <kbd>${j + 1}</kbd></button>`).join("");
    opts.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => answer(b.dataset.e)));
  };
  const answer = (e) => { if (!cur) return; if (e === cur) correct++; cur = null; next(); };
  const key = (e) => { const b = opts.querySelectorAll("[data-e]")[+e.key - 1]; if (b) b.click(); };
  addEventListener("keydown", key); next();
  return () => removeEventListener("keydown", key);
}

// a row of tiles that follows a rule (count, angle or both); pick the tile that comes next
function tileSVG({ n, a }) {
  const dots = Array.from({ length: n }, (_, j) => { const ang = (j / Math.max(n, 1)) * Math.PI * 2; const r = n === 1 ? 0 : 13; return `<circle cx="${30 + r * Math.cos(ang)}" cy="${30 + r * Math.sin(ang)}" r="4.5"/>`; }).join("");
  return `<svg class="nf-tile" viewBox="0 0 60 60" aria-hidden="true"><rect x="2" y="2" width="56" height="56" rx="8" class="bg"/><line x1="30" y1="8" x2="30" y2="20" transform="rotate(${a} 30 30)" class="bar"/>${dots}</svg>`;
}
function reasoning(box, finish) {
  const N = 10; let k = -1, correct = 0, ans = null; const t0 = performance.now();
  box.innerHTML = `<div class="nf-arena nf-seq"></div><div class="nf-prog"></div><p class="muted small">${L("Which tile comes next?")}</p><div class="nf-opts tiles"></div>`;
  const arena = box.querySelector(".nf-arena"), opts = box.querySelector(".nf-opts"), prog = box.querySelector(".nf-prog");
  const next = () => {
    k++; if (k >= N) { const min = (performance.now() - t0) / 60000; return finish({ v: r1(correct / min), accuracy: Math.round(100 * correct / N) }); }
    const dn = pick([1, -1, 0, 1]), da = pick([45, 90, 0, -45]), n0 = dn < 0 ? 5 : 1 + Math.floor(Math.random() * 2), a0 = 45 * Math.floor(Math.random() * 8);
    const fixDn = dn === 0 && da === 0 ? 1 : dn;
    const at = (j) => ({ n: Math.max(1, Math.min(6, n0 + fixDn * j)), a: (a0 + da * j + 360) % 360 });
    const seq = [0, 1, 2, 3].map(at), right = at(4);
    const wrong = shuffle([{ n: right.n, a: (right.a + 90) % 360 }, { n: Math.max(1, right.n + (right.n > 3 ? -1 : 1)), a: right.a }, { n: seq[3].n, a: seq[3].a }, { n: Math.max(1, right.n + (right.n > 3 ? -2 : 2)), a: (right.a + 45) % 360 }])
      .filter((w) => !(w.n === right.n && w.a === right.a)).slice(0, 3);
    const choices = shuffle([right, ...wrong]); ans = choices.indexOf(right);
    arena.innerHTML = seq.map(tileSVG).join("") + `<span class="nf-q">?</span>`; prog.textContent = `${k + 1} / ${N}`;
    opts.innerHTML = choices.map((c, j) => `<button class="secondary" data-i="${j}" aria-label="${L("Option")} ${j + 1}">${tileSVG(c)}<kbd>${j + 1}</kbd></button>`).join("");
    opts.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => answer(+b.dataset.i)));
  };
  const answer = (i) => { if (ans == null) return; if (i === ans) correct++; ans = null; next(); };
  const key = (e) => { const b = opts.querySelectorAll("[data-i]")[+e.key - 1]; if (b) b.click(); };
  addEventListener("keydown", key); next();
  return () => removeEventListener("keydown", key);
}

function tracking(box, finish) {
  const DUR = 20000; let raf = 0, t0 = 0, px = null, py = null, sum = 0, n = 0;
  box.innerHTML = `<div class="nf-arena nf-track" style="touch-action:none"><i class="nf-target"></i><div class="nf-stim small">${L("Press and hold here, then follow the light")}</div><div class="nf-prog"></div></div>`;
  const ar = box.querySelector(".nf-arena"), dot = box.querySelector(".nf-target"), prog = box.querySelector(".nf-prog"), msg = box.querySelector(".nf-stim");
  const mv = (e) => { const r = ar.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; py = (e.clientY - r.top) / r.height; };
  const frame = (now) => {
    const t = (now - t0) / 1000, x = 0.5 + 0.36 * Math.sin(t * 0.9) * Math.cos(t * 0.31), y = 0.5 + 0.34 * Math.sin(t * 1.3 + 1);
    dot.style.left = x * 100 + "%"; dot.style.top = y * 100 + "%";
    const r = ar.getBoundingClientRect(), d = px == null ? 0.5 : Math.hypot((px - x) * r.width, (py - y) * r.height) / r.width;
    sum += Math.min(d, 0.5); n++; prog.textContent = `${Math.max(0, Math.ceil((DUR - (now - t0)) / 1000))} s`;
    if (now - t0 >= DUR) return finish({ v: r1((100 * sum) / n), samples: n });
    raf = requestAnimationFrame(frame);
  };
  const start = (e) => { if (t0) return; mv(e); msg.textContent = ""; t0 = performance.now(); raf = requestAnimationFrame(frame); };
  ar.addEventListener("pointerdown", start); ar.addEventListener("pointermove", mv);
  return () => cancelAnimationFrame(raf);
}

function tapping(box, finish) {
  const N = 16; let k = -1, shown = 0, hits = 0, misses = 0; const times = [];
  box.innerHTML = `<div class="nf-arena nf-taps" style="touch-action:manipulation"><button class="nf-dot" aria-label="${L("Target")}"></button><div class="nf-prog"></div></div>`;
  const ar = box.querySelector(".nf-arena"), dot = box.querySelector(".nf-dot"), prog = box.querySelector(".nf-prog");
  const next = () => {
    k++; if (k >= N) { const mt = median(times) || 1500; return finish({ v: Math.round(mt * (1 + misses / N)), hits, misses, mt: Math.round(mt) }); }
    const size = [26, 34, 44][k % 3]; dot.style.width = dot.style.height = size + "px";
    dot.style.left = `calc(${6 + Math.random() * 88}% - ${size / 2}px)`; dot.style.top = `calc(${10 + Math.random() * 78}% - ${size / 2}px)`;
    prog.textContent = `${k + 1} / ${N}`; shown = performance.now();
  };
  dot.addEventListener("pointerdown", (e) => { e.stopPropagation(); hits++; times.push(performance.now() - shown); next(); });
  ar.addEventListener("pointerdown", () => { if (k >= 0 && k < N) misses++; });
  next(); return () => {};
}

export const TASKS = [
  { id: "nback", name: ["Signal echo"], dom: ["Working memory · 2-back"], dir: 1, unit: "%", min: 1, run: nback,
    how: ["Symbols appear one by one. Press when a symbol is the same as the one two steps back."] },
  { id: "attention", name: ["Docking arrows"], dom: ["Attention · flanker"], dir: -1, unit: "ms", min: 1, run: attention,
    how: ["Answer the direction of the middle arrow, as fast and correctly as you can."] },
  { id: "spatial", name: ["Ship or mirror"], dom: ["Spatial orientation · rotation"], dir: 1, unit: "/min", min: 1, run: spatial,
    how: ["Two ships. Is the right one the same ship turned, or a mirror image?"] },
  { id: "risk", name: ["Oxygen tanks"], dom: ["Risk decisions · BART"], dir: 0, unit: "pumps", min: 1.5, run: risk,
    how: ["Pump tanks for points and store them before they burst. There is no right answer: only a change from your usual style is noted."] },
  { id: "emotion", name: ["Crew faces"], dom: ["Emotion recognition"], dir: 1, unit: "/min", min: 1, run: emotion,
    how: ["Name the emotion on each face."] },
  { id: "reasoning", name: ["Pattern lock"], dom: ["Abstract reasoning"], dir: 1, unit: "/min", min: 1.5, run: reasoning,
    how: ["Find the rule in the row of tiles and pick the tile that comes next."] },
  { id: "tracking", name: ["Steady hand"], dom: ["Fine motor · tracking"], dir: -1, unit: "%", min: 0.5, run: tracking,
    how: ["Keep your finger or pointer on the moving light for 20 seconds."] },
  { id: "tapping", name: ["Target taps"], dom: ["Fine motor · tapping"], dir: -1, unit: "ms", min: 0.5, run: tapping,
    how: ["Tap each target as soon as it appears."] },
];
export const taskById = (id) => TASKS.find((t) => t.id === id);

/* ───────── series and drift for every measure (also used by the console) ───────── */
export function seriesOf(S, id) {
  if (id === "pvt") return (S.pvt || []).map((p) => ({ v: p.ms, day: p.day, pre: !!p.pre }));
  if (id === "memory") return (S.memory || []).map((m) => ({ v: m.span, day: m.day, pre: !!m.pre }));
  return (S.cog || []).filter((c) => c.t === id).map((c) => ({ v: c.v, day: c.day }));
}
export const MEASURES = [
  { id: "pvt", name: ["Reaction (PVT)"], dir: -1, unit: "ms", minSd: 15 },
  { id: "memory", name: ["Memory span"], dir: 1, unit: "", minSd: 0.7 },
  ...TASKS.map((t) => ({ id: t.id, name: t.dom, dir: t.dir, unit: t.unit, minSd: { nback: 6, attention: 40, spatial: 1.5, risk: 2, emotion: 2, reasoning: 1, tracking: 0.6, tapping: 40 }[t.id] })),
];
export function cogDrift(S) {
  return MEASURES.map((m) => ({ ...m, ...drift(seriesOf(S, m.id), { dir: m.dir, minSd: m.minSd }), series: seriesOf(S, m.id) }));
}
// the three tasks of the day (rotates, so each domain comes back every few days)
export function todaysSet(day) { const k = (day * 3) % TASKS.length; return [0, 1, 2].map((j) => TASKS[(k + j) % TASKS.length]); }

/* ───────── panels ───────── */
export function openCognition(push) {
  const app = A(); (push ? app.sub : app.openPanel)(L("Brain check"), renderHub, { wide: true });
}
// one small drawing per task, made from what you actually do in it
const GLYPH = {
  pvt: `<circle cx="24" cy="24" r="6" class="f"/><path d="M8 40 L18 30 M40 8 L30 18 M8 8 L18 18"/>`,
  memory: `<rect x="8" y="8" width="9" height="9" rx="2" class="f"/><rect x="20" y="8" width="9" height="9" rx="2"/><rect x="32" y="8" width="9" height="9" rx="2"/><rect x="8" y="20" width="9" height="9" rx="2"/><rect x="20" y="20" width="9" height="9" rx="2" class="f"/><rect x="32" y="20" width="9" height="9" rx="2"/><rect x="8" y="32" width="9" height="9" rx="2"/><rect x="20" y="32" width="9" height="9" rx="2"/><rect x="32" y="32" width="9" height="9" rx="2" class="f"/>`,
  nback: `<path d="M10 30 L16 18 L22 30 Z" class="f"/><path d="M26 30 L32 18 L38 30 Z"/><path d="M12 38 Q24 46 36 38" /><path d="M33 35 L36 38 L33 41"/>`,
  attention: `<path d="M6 24 L12 18 M6 24 L12 30 M16 24 L22 18 M16 24 L22 30"/><path d="M42 24 L36 18 M42 24 L36 30" class="hot"/><path d="M32 24 L26 18 M32 24 L26 30"/>`,
  spatial: `<path d="M8 12 h8 v16 h8 v6 h-16 z" class="f"/><path d="M40 12 h-8 v16 h-8 v6 h16 z"/><path d="M24 6 v36" class="dash"/>`,
  risk: `<rect x="15" y="10" width="18" height="30" rx="6"/><rect x="18" y="22" width="12" height="15" rx="3" class="f"/><path d="M24 4 v6 M19 6 h10"/>`,
  emotion: `<circle cx="24" cy="24" r="16"/><circle cx="18" cy="21" r="1.8" class="f"/><circle cx="30" cy="21" r="1.8" class="f"/><path d="M17 29 Q24 35 31 29"/>`,
  reasoning: `<rect x="7" y="7" width="14" height="14" rx="3"/><rect x="27" y="7" width="14" height="14" rx="3"/><rect x="7" y="27" width="14" height="14" rx="3"/><rect x="27" y="27" width="14" height="14" rx="3" class="dash"/><circle cx="14" cy="14" r="2" class="f"/><circle cx="31" cy="14" r="2" class="f"/><circle cx="37" cy="14" r="2" class="f"/><circle cx="11" cy="34" r="2" class="f"/><circle cx="17" cy="34" r="2" class="f"/><circle cx="14" cy="38" r="2" class="f"/>`,
  tracking: `<path d="M6 34 Q16 10 26 24 T44 14" class="dash"/><circle cx="36" cy="18" r="5" class="f"/>`,
  tapping: `<circle cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="9"/><circle cx="24" cy="24" r="3" class="f"/>`,
};
const glyph = (id, cls = "") => `<svg class="cg-glyph ${cls}" viewBox="0 0 48 48" aria-hidden="true">${GLYPH[id] || ""}</svg>`;
// plain words for every game: what you do, how to play, the controls, how long
export const PLAIN = {
  pvt: { name: "Catch the meteor", trains: "reaction speed", play: "Tap as soon as the meteor appears.", time: "1 min" },
  memory: { name: "Fix the panel", trains: "memory", play: "Repeat the order the panels light up.", time: "1–2 min" },
  nback: { trains: "working memory", play: "Press when a symbol matches the one from 2 steps before.", time: "1 min", rounds: "22 symbols",
    steps: ["Symbols appear one at a time.", "If the symbol is the same as the one two steps back, press.", "Otherwise do nothing and wait."], keys: [["Space", "or tap the button: it matches"]] },
  attention: { trains: "focus", play: "Say which way the middle arrow points.", time: "1 min", rounds: "24 rounds",
    steps: ["A row of five arrows appears.", "Look only at the arrow in the middle.", "Answer its direction, fast and correctly."], keys: [["←", "left"], ["→", "right"]] },
  spatial: { trains: "spatial thinking", play: "Same ship turned, or its mirror image?", time: "1 min", rounds: "12 rounds",
    steps: ["You see two ships side by side.", "The right one is turned around.", "Decide: is it the same ship, or a mirror image of it?"], keys: [["S", "same"], ["M", "mirror"]] },
  risk: { trains: "risk decisions", play: "Pump for points, store them before the tank bursts.", time: "1–2 min", rounds: "10 tanks",
    steps: ["Each pump adds 1 point to the tank.", "Press Store to keep the points.", "If the tank bursts first, its points are lost. There is no right answer."], keys: [["P", "pump"], ["Enter", "store"]] },
  emotion: { trains: "reading emotions", play: "Say what each face is feeling.", time: "1 min", rounds: "12 faces",
    steps: ["A face appears.", "Pick the emotion that fits it best."], keys: [["1–4", "or tap an answer"]] },
  reasoning: { trains: "logic", play: "Find the rule and pick the tile that comes next.", time: "1–2 min", rounds: "10 puzzles",
    steps: ["Four tiles follow a rule: the dots, the line or both change.", "Work out the rule.", "Pick the fifth tile."], keys: [["1–4", "or tap a tile"]] },
  tracking: { trains: "steady hands", play: "Keep your finger on the moving light.", time: "20 s",
    steps: ["Press and hold on the screen.", "Follow the light as closely as you can for 20 seconds."], keys: [["Mouse", "or finger"]] },
  tapping: { trains: "precise taps", play: "Tap each target as fast as you can.", time: "30 s", rounds: "16 targets",
    steps: ["A target appears somewhere on the screen.", "Tap it. The next one appears straight away."], keys: [["Mouse", "or finger"]] },
};
// how you're doing, in plain words, with a coloured dot
function status(d) {
  if (!d.ready) return `<span class="cg-st cg-nb">${d.need >= 3 && !d.series.length ? L("New") : L(`Play ${d.need} more to see your normal`)}</span>`;
  const words = d.dir === 0 ? [L("Normal for you"), L("A bit different from usual"), L("Different from your usual lately")] : [L("Normal for you"), L("A bit below your usual"), L("Below your usual lately")];
  return `<span class="cg-st lv${d.level}"><i></i>${words[d.level]}</span>`;
}
const lvTag = status;
export function sparkSVG(series, base, dir, w = 120, h = 30) {
  if (!series.length) return "";
  const vs = series.map((x) => x.v), lo = Math.min(...vs, base ? base.mean - 2 * base.sd : Infinity), hi = Math.max(...vs, base ? base.mean + 2 * base.sd : -Infinity);
  const sy = (v) => h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6), sx = (i) => (series.length === 1 ? w / 2 : 3 + (i / (series.length - 1)) * (w - 6));
  const band = base ? `<rect x="0" width="${w}" y="${sy(base.mean + base.sd)}" height="${Math.max(1, sy(base.mean - base.sd) - sy(base.mean + base.sd))}" class="band"/><line x1="0" x2="${w}" y1="${sy(base.mean)}" y2="${sy(base.mean)}" class="mid"/>` : "";
  return `<svg class="nf-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${L("trend")}">${band}<polyline points="${series.map((x, i) => `${sx(i)},${sy(x.v)}`).join(" ")}" class="ln"/>${series.map((x, i) => (x.pre ? `<circle cx="${sx(i)}" cy="${sy(x.v)}" r="1.8" class="pre"/>` : "")).join("")}</svg>`;
}
function renderHub(b) {
  const app = A(), S = app.S, set = todaysSet(S.day), dr = cogDrift(S), got = S.daily.got;
  const left = set.filter((x) => !got["cog_" + x.id]), doneN = 3 - left.length;
  const card = (id) => { const P = PLAIN[id], task = taskById(id), done = task ? got["cog_" + id] : got[id];
    return `<button class="cg-card ${done ? "done" : ""}" data-play="${id}">${glyph(id)}
      <span class="cg-cn"><b>${esc(task ? L(...task.name) : P.name)}</b><span>${esc(P.play)}</span></span>
      <span class="cg-cm">${esc(P.time)}<em>${done ? "✓" : `+${task ? COG_COIN : 15}`}</em></span></button>`; };
  const prog = (d) => { const task = taskById(d.id), P = PLAIN[d.id];
    return `<div class="cg-prow">${glyph(d.id)}<span class="cg-pn"><b>${esc(task ? L(...task.name) : P.name)}</b><small>${esc(P.trains)}</small></span>
      <span class="cg-rs">${sparkSVG(d.series.slice(-14), d.base, d.dir, 110, 26)}</span>${status(d)}</div>`; };
  b.innerHTML = `<div class="cg">
    <p class="cg-lead">${L("Short games that show how sharp you are today, compared only with your own usual.")}</p>
    <section class="cg-hero ${left.length ? "" : "done"}">
      <div class="cg-hero-l"><span class="cg-kicker">${L("Today's check-in")}</span>
        <h3>${left.length ? L(`3 games · about 3 minutes`) : L("Done for today")}</h3>
        <ol class="cg-seq">${set.map((x) => `<li class="${got["cog_" + x.id] ? "ok" : ""}">${glyph(x.id)}<span>${esc(L(...x.name))}</span></li>`).join("")}</ol></div>
      <div class="cg-hero-r">${left.length ? `<button class="primary cg-start" id="cg-start">${doneN ? L(`Continue · ${doneN} of 3 done`) : L("Start today's check-in")}</button>
        <span class="cg-hint">+${COG_COIN} ${L("coins for each game you play. Your score never changes the coins.")}</span>`
        : `<span class="cg-done">✓ ${L("All 3 played. Come back tomorrow, or play any game below.")}</span>`}</div>
    </section>
    <h3 class="cg-h">${L("Play any game")}</h3>
    <div class="cg-grid">${["pvt", "memory", ...TASKS.map((x) => x.id)].map(card).join("")}</div>
    <h3 class="cg-h">${L("How you're doing")}</h3>
    <div class="cg-list">${dr.map(prog).join("")}</div>
    <p class="cg-foot-note">${L("The shaded band on each line is your normal range. One bad day does not count; only a few in a row do.")}</p>
    <h3 class="cg-h">${L("More")}</h3>
    <div class="cg-more">
      <button class="cg-card" data-more="psy"><svg class="cg-glyph" viewBox="0 0 48 48" aria-hidden="true"><path d="M14 10h20v30H14z"/><path d="M19 18h10M19 24h10M19 30h6"/></svg>
        <span class="cg-cn"><b>${L("Full assessment (ASTRO-PSY)")}</b><span>${L("Questionnaires, reaction and 8 tasks, as used for crew selection.")}</span></span><span class="cg-cm">15–25 min<em>${got.astro ? "✓" : "+40"}</em></span></button>
      <button class="cg-card" data-more="mood"><svg class="cg-glyph" viewBox="0 0 48 48" aria-hidden="true"><path d="M30 10a14 14 0 1 0 8 24 12 12 0 0 1-8-24z" class="f"/></svg>
        <span class="cg-cn"><b>${L("Mood check-in")}</b><span>${L("Sleep, energy and stress, five sliders.")}</span></span><span class="cg-cm">30 s<em>${got.mood ? "✓" : "+10"}</em></span></button>
    </div></div>`;
  b.querySelector("#cg-start")?.addEventListener("click", () => runTask(left[0].id, left.slice(1).map((x) => x.id)));
  b.querySelectorAll("[data-play]").forEach((x) => (x.onclick = () => { const id = x.dataset.play; if (id === "pvt") app.playPVT(); else if (id === "memory") app.playMemory(); else runTask(id); }));
  b.querySelector('[data-more="psy"]').onclick = () => app.openPsy(true);
  b.querySelector('[data-more="mood"]').onclick = () => app.playMood();
}
// queue: the games still to play in today's check-in, after this one
export function runTask(id, queue = []) {
  const t = taskById(id), app = A(), P = PLAIN[id];
  app.sub(L(...t.name), (b) => {
    b.innerHTML = `<div class="cg-intro">
      <div class="cg-intro-top">${glyph(t.id, "big")}<div><h3>${esc(L(...t.name))}</h3><span class="cg-skill">${L("Trains")} ${esc(P.trains)} · ${esc(P.time)}${P.rounds ? " · " + esc(P.rounds) : ""}</span></div></div>
      <div class="cg-how"><h4>${L("How to play")}</h4><ol>${P.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
        <div class="cg-keys">${P.keys.map(([k, w]) => `<span><kbd>${esc(k)}</kbd>${esc(w)}</span>`).join("")}</div></div>
      <button class="primary cg-go" id="nf-go">${L("Start")}</button></div><div id="nf-box" aria-live="polite"></div>`;
    let stop = () => {};
    app.setCleanup(() => stop());
    b.querySelector("#nf-go").onclick = (e) => {
      e.target.closest(".cg-intro").hidden = true;
      const box = b.querySelector("#nf-box");
      stop = t.run(box, (res) => { stop(); stop = () => {}; done(b, t, res, queue); }) || (() => {});
      box.querySelector(".nf-arena")?.focus?.();
    };
  });
}
function done(b, t, res, queue = []) {
  const app = A(), S = app.S;
  const clean = {}; for (const k in res) if (typeof res[k] === "number" && Number.isFinite(res[k])) clean[k] = res[k];
  (S.cog ||= []).push({ day: S.day, t: t.id, ...clean }); S.cog = S.cog.slice(-600);
  const d = cogDrift(S).find((x) => x.id === t.id);
  app.logAct("test", `${L(...t.name)} · ${clean.v} ${t.unit}`, d.level >= 2 ? "warn" : "ok");
  const first = !S.daily.got["cog_" + t.id];
  if (first) { S.daily.got["cog_" + t.id] = true; app.addCoins(COG_COIN, L(...t.name)); }
  app.save();
  const cmp = !d.ready ? L(`Play ${d.need} more time${d.need === 1 ? "" : "s"} and Nabu will know your normal for this game.`)
    : d.level === 0 ? L("Normal for you.") : d.level === 1 ? L("A little below your usual lately. Worth keeping an eye on, nothing more.")
    : L("Below your usual for a few sessions now. A rest, sleep or a talk can help.");
  b.querySelector("#nf-box").innerHTML = `<div class="card cg-result">${glyph(t.id, "big")}<div class="cg-score"><b>${clean.v}</b><span>${esc(t.unit)}</span></div><p>${cmp}</p>
    ${d.ready ? `<p>${sparkSVG(d.series.slice(-14), d.base, t.dir, 260, 54)}</p>` : ""}
    <p class="muted small">${first ? L(`+${COG_COIN} coins for taking part.`) : L("Already rewarded today; the result still counts for your trend.")}</p>
    ${d.level >= 2 ? `<button class="primary" id="nf-cm">${L("See self-care options")}</button>` : ""}
    ${queue.length ? `<button class="primary cg-go" id="nf-next">${L(`Next game: ${L(...taskById(queue[0]).name)} ›`)}</button>` : ""}
    <button class="secondary" id="nf-again">${queue.length ? L("Stop here") : L("Back to Brain check")}</button></div>`;
  b.querySelector("#nf-again").onclick = () => app.back();
  b.querySelector("#nf-next")?.addEventListener("click", () => { app.back(); setTimeout(() => runTask(queue[0], queue.slice(1)), 60); });
  b.querySelector("#nf-cm")?.addEventListener("click", () => window.NABU_FEATURES?.openCountermeasures?.(true, "cognition"));
}
export { LEVEL_NAME };
