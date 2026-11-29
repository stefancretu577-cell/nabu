/* Safety watch detectors: simulated sequences → does each one raise the right alarm, and only that one?
   node tools/safety-test.js, or tools/test.html?t=safety-test.js */
import { createFallDetector, createMotionDetector, createShakeDetector, createFireDetector, profiles, soundGroups, matchRoom } from "../features/safety/detect.js";

// a person facing a laptop camera: shoulders at y0, head above; `fall` moves everything down, `lie` turns the torso
function body(t, { y = 0.55, x = 0.5, sw = 0.25, lie = 0, hips = true, noseUp = 0.12, jitter = 0 } = {}) {
  const j = () => (Math.random() - 0.5) * jitter, a = (lie * Math.PI) / 180;
  const ls = { x: x - sw / 2 + j(), y: y + j(), v: 1 }, rs = { x: x + sw / 2 + j(), y: y + j(), v: 1 };
  const hm = { x: x + Math.sin(a) * 0.3, y: y + Math.cos(a) * 0.3 };
  return { t, person: true, ls, rs, nose: { x: x + j(), y: y - noseUp + j(), v: 1 }, lh: hips ? { ...hm, x: hm.x - 0.08, v: 1 } : null, rh: hips ? { ...hm, x: hm.x + 0.08, v: 1 } : null };
}
function play(frames, extra) { const d = createFallDetector(); let fired = null, last; for (const f of frames) { last = d.push(f, extra); if (last.fire) fired = last; } return { fired, last }; }
const seq = (ms, fps, fn) => Array.from({ length: Math.round((ms / 1000) * fps) }, (_, i) => fn((i * 1000) / fps, i));

export async function run() {
  const out = [], fails = [];
  const check = (name, ok, extra = "") => { out.push(`  ${ok ? "ok  " : "FAIL"} ${name}${extra ? " · " + extra : ""}`); if (!ok) fails.push(name); };

  // faint: sitting upright 3 s, falls sideways in 0.6 s, lies still 8 s
  const faint = [...seq(3000, 10, (t) => body(t, { jitter: 0.004 })), ...seq(600, 10, (t) => body(3000 + t, { y: 0.55 + (t / 600) * 0.3, lie: (t / 600) * 75 })),
    ...seq(8000, 10, (t) => body(3600 + t, { y: 0.85, lie: 75, noseUp: -0.02, jitter: 0.003 }))];
  let r = play(faint, { thud: true });
  check("faint: fast drop, lying, still → alarm", !!r.fired, r.fired ? r.fired.signals.join(", ") : r.last.state);
  check("faint alarm comes after ≥ 5 s still, not at the drop", r.fired && r.fired.stillFor >= 5000);
  check("a thud raises the confidence", r.fired && r.fired.confidence > 0.75, r.fired ? String(r.fired.confidence) : "");
  // faint with a few jerks (syncope myoclonus) still triggers
  const jerky = faint.map((f, i) => (i > 50 && i % 18 === 0 ? body(f.t, { y: 0.85, lie: 75, noseUp: -0.02, jitter: 0.08 }) : f));
  check("brief jerks while lying do not cancel the alarm", !!play(jerky).fired);
  // slumps forward and falls out of the bottom of the picture, then nobody in view
  const out1 = [...seq(2000, 10, (t) => body(t)), ...seq(500, 10, (t) => body(2000 + t, { y: 0.55 + (t / 500) * 0.35 })), ...seq(7000, 10, (t) => ({ t: 2500 + t, person: false }))];
  check("falls out of the bottom of the picture → alarm", !!play(out1).fired);
  // sits down normally: slow, stays upright
  check("sitting down slowly → no alarm", !play([...seq(3000, 10, (t) => body(t, { y: 0.3 + (t / 3000) * 0.25 })), ...seq(8000, 10, (t) => body(3000 + t, { y: 0.55, jitter: 0.003 }))]).fired);
  // bends down to pick something up and comes back
  check("bending down and back up → no alarm", !play([...seq(2000, 10, (t) => body(t)), ...seq(600, 10, (t) => body(2000 + t, { y: 0.55 + (t / 600) * 0.3, lie: 40 })),
    ...seq(2000, 10, (t) => body(2600 + t, { y: 0.85, lie: 40, jitter: 0.05 })), ...seq(800, 10, (t) => body(4600 + t, { y: 0.85 - (t / 800) * 0.3 })), ...seq(6000, 10, (t) => body(5400 + t))]).fired);
  // lies down slowly on purpose (no fast drop)
  check("lying down slowly on purpose → no alarm", !play([...seq(2000, 10, (t) => body(t)), ...seq(4000, 10, (t) => body(2000 + t, { y: 0.55 + (t / 4000) * 0.3, lie: (t / 4000) * 80 })), ...seq(9000, 10, (t) => body(6000 + t, { y: 0.85, lie: 80 }))]).fired);
  // walks out of the picture sideways
  check("walking out of the picture sideways → no alarm", !play([...seq(2000, 10, (t) => body(t, { x: 0.5 + t / 2000 * 0.6 })), ...seq(8000, 10, (t) => ({ t: 2000 + t, person: false }))]).fired);
  // falls but gets up after 3 s
  check("falls but gets up within 3 s → no alarm", !play([...seq(2000, 10, (t) => body(t)), ...seq(500, 10, (t) => body(2000 + t, { y: 0.55 + (t / 500) * 0.3, lie: 70 })),
    ...seq(3000, 10, (t) => body(2500 + t, { y: 0.85, lie: 70 })), ...seq(1000, 10, (t) => body(5500 + t, { y: 0.85 - t / 1000 * 0.3 })), ...seq(8000, 10, (t) => body(6500 + t))]).fired);

  // device motion: free fall then impact; and shaking
  const m = createMotionDetector(); let ev = new Set();
  for (let t = 0; t <= 2000; t += 20) { const a = t < 1000 ? 9.8 : t < 1300 ? 0.5 : t < 1320 ? 40 : 9.8; m.push({ t, ax: 0, ay: a, az: 0 }).events.forEach((e) => ev.add(e)); }
  check("device: free fall then impact → fall", ev.has("fall") && ev.has("impact"), [...ev].join(","));
  const m2 = createMotionDetector(); ev = new Set();
  for (let t = 0; t <= 4000; t += 20) m2.push({ t, ax: 6 * Math.sin(t / 25), ay: 9.8, az: 4 * Math.cos(t / 31) }).events.forEach((e) => ev.add(e));
  check("device: strong vibration for 2 s → shaking", ev.has("shaking"));
  const m3 = createMotionDetector(); ev = new Set();
  for (let t = 0; t <= 4000; t += 20) m3.push({ t, ax: 0.3 * Math.sin(t / 200), ay: 9.8, az: 0 }).events.forEach((e) => ev.add(e));
  check("device: held in the hand → nothing", ev.size === 0, [...ev].join(","));

  // camera shake: a textured picture shifted back and forth
  const W = 80, H = 60, tex = (dx, dy) => { const g = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 128 + 60 * Math.sin((x + dx) / 3) + 50 * Math.cos((y + dy) / 4); return g; };
  const sh = createShakeDetector(); let shook = false;
  for (let t = 0; t <= 3000; t += 100) { const s = (Math.floor(t / 100) % 2 ? 3 : -3); shook = sh.push(t, profiles(tex(s, s / 2), W, H)).shaking || shook; }
  check("camera: picture jumping back and forth → shaking", shook);
  const sh2 = createShakeDetector(); shook = false;
  for (let t = 0; t <= 3000; t += 100) shook = sh2.push(t, profiles(tex(0, 0), W, H)).shaking || shook;
  check("camera: still picture → no shaking", !shook);

  // fire: a small flickering flame-coloured patch; a red poster that does not flicker; the whole room turning orange
  const frame = (fn) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const [r, g, b] = fn(i % W, Math.floor(i / W)); d.set([r, g, b, 255], i * 4); } return d; };
  const fd = createFireDetector(W, H); let fire = false;
  for (let t = 0; t <= 5000; t += 125) { const k = Math.floor(t / 125); fire = fd.push(t, frame((x, y) => (x > 30 && x < 40 && y > 30 && y < 42 && (x + y + k) % 2 ? [255, 160, 40] : [70, 70, 80]))).fire || fire; }
  check("camera: flickering flame-coloured patch for > 3 s → fire", fire);
  const fd2 = createFireDetector(W, H); fire = false;
  for (let t = 0; t <= 5000; t += 125) fire = fd2.push(t, frame((x, y) => (x > 30 && x < 40 && y > 30 && y < 42 ? [255, 160, 40] : [70, 70, 80]))).fire || fire;
  check("camera: steady orange poster → no fire", !fire);
  const fd3 = createFireDetector(W, H); fire = false;
  for (let t = 0; t <= 5000; t += 125) { const k = Math.floor(t / 125); fire = fd3.push(t, frame(() => (k % 2 ? [255, 150, 50] : [240, 140, 60]))).fire || fire; }
  check("camera: whole room light changing → no fire", !fire);

  // sounds and rooms
  const sg = soundGroups([{ categoryName: "Smoke detector, smoke alarm", score: 0.62 }, { categoryName: "Speech", score: 0.2 }]);
  check("sound: smoke alarm label → alarm group", sg.alarm === 0.62 && sg.top.name.startsWith("Smoke"));
  const rooms = [{ name: "Bedroom", embs: [[1, 0, 0.2]] }, { name: "Kitchen", embs: [[0, 1, 0.1]] }];
  check("room: closest taught room is found", matchRoom([0.9, 0.1, 0.2], rooms).name === "Bedroom");
  check("room: an unknown place is not forced into a room", matchRoom([0, 0, 1], rooms).name === null);

  const pass = !fails.length;
  return { pass, text: ["Safety watch detectors", ...out, pass ? "PASS" : `FAIL (${fails.length})`].join("\n") };
}
if (typeof process !== "undefined" && process.argv && import.meta.url === `file://${process.argv[1]}`) { run().then((r) => { console.log(r.text); process.exit(r.pass ? 0 : 1); }); }
