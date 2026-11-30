/* Safety watch · detectors (pure logic, no camera, no DOM). Tested by tools/safety-test.js.

   1. Faint / fall (camera, body pose). A laptop or tablet camera mostly sees the head and shoulders, sometimes the hips.
      Features from the pose-based fall-detection literature (torso angle, descent speed, height ratio, a short voting
      buffer; e.g. Mali & Jaiswal 2025) plus the video picture of syncope (Lempert 1994: loss of postural tone, a fall,
      then lying still for ~12 s apart from brief jerks):
        DROP      the upper body (shoulders + nose) falls ≥ 1 shoulder-width, or ≥ 22 % of the frame, within 1.2 s,
                  confirmed on 3 frames; or the person leaves the frame through the bottom while moving down fast
        DOWN      after the drop: torso ≥ 55° from vertical (if the hips are visible), or the head below the shoulders,
                  or the shoulders tilted ≥ 35°, or the person is gone from the frame
        STILL     ≥ 5 s with almost no movement (brief jerks < 0.6 s are allowed: syncope often has a few)
      Alarm = DROP, then DOWN, then STILL. Extra evidence (a thud, a device impact, eyes closed) raises the confidence and
      is listed, but a slow, deliberate lying down (no DROP) never triggers it, and getting up again cancels it.
   2. Device motion (phones / tablets): free fall (|a| < 3 m/s² for ≥ 120 ms), impact (|a| > 25 m/s²), shaking
      (high-passed acceleration RMS > 2.5 m/s² for ≥ 2 s).
   3. Camera shake (laptops, no accelerometer): the whole picture shifts back and forth ≥ 1.5 px (of 80) with ≥ 4
      direction changes in 2 s.
   4. Fire (camera): a bright orange-yellow patch (little blue, brighter than the room) that stays in place while its
      shape flickers, for ≥ 3 s. Skin, wood, lamps, a moving face or an orange shirt walking past do not count; faces
      and hands found by the body model are left out. A whole-picture colour change (lights, sunset) is ignored.
   5. Sounds (YAMNet / AudioSet labels): smoke or fire alarm (only those), crash / glass / explosion, thud, scream. */

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const vis = (p, v = 0.5) => p && (p.v == null || p.v >= v);

/* ───────── 1. faint / fall from body pose ───────── */
// frame: { t (ms), person: bool, nose, ls, rs, lh, rh: { x, y, v } in 0..1 picture coordinates (y down) }
export function createFallDetector(o = {}) {
  const C = { dropSW: 1.0, dropFrac: 0.22, dropWin: 1200, confirm: 3, torsoDeg: 55, tiltDeg: 35, stillMs: 5000, jerkMs: 600, stillMove: 0.35, window: 15000, ...o };
  let hist = [], dropAt = null, dropN = 0, exited = false, preY = null, stillSince = null, movingSince = null, lastPt = null, lastSeen = null, fired = false;
  const reset = () => { dropAt = null; dropN = 0; exited = false; preY = null; stillSince = null; movingSince = null; fired = false; };
  function posture(f) {
    const sm = mid(f.ls, f.rs), out = { torso: null, headBelow: false, tilt: 0 };
    if (vis(f.lh) && vis(f.rh)) { const hm = mid(f.lh, f.rh); out.torso = Math.abs(Math.atan2(sm.x - hm.x, hm.y - sm.y)) * 180 / Math.PI; }
    if (vis(f.nose)) out.headBelow = f.nose.y > sm.y + 0.02;
    out.tilt = Math.abs(Math.atan2(f.rs.y - f.ls.y, f.rs.x - f.ls.x) * 180 / Math.PI); if (out.tilt > 90) out.tilt = 180 - out.tilt;
    out.down = (out.torso != null && out.torso >= C.torsoDeg) || out.headBelow || out.tilt >= C.tiltDeg;
    return out;
  }
  function push(f, extra = {}) {
    const t = f.t, ok = f.person && vis(f.ls) && vis(f.rs);
    const res = { state: "watching", signals: [], confidence: 0 };
    if (ok) {
      const sm = mid(f.ls, f.rs), y = vis(f.nose) ? (sm.y * 2 + f.nose.y) / 3 : sm.y, sw = Math.max(dist(f.ls, f.rs), 0.06);
      hist.push({ t, y, x: sm.x, sw }); hist = hist.filter((h) => t - h.t <= C.dropWin);
      const top = hist.reduce((m, h) => (h.y < m.y ? h : m), hist[0]);
      const descent = y - top.y, fell = descent >= C.dropSW * top.sw || descent >= C.dropFrac;
      if (dropAt == null) { if (fell) { if (++dropN >= C.confirm) { dropAt = t; preY = top.y; exited = false; } } else dropN = 0; }
      const p = posture(f);
      // movement since the last frame, as a share of shoulder width per second
      const pts = [f.ls, f.rs, f.nose, f.lh, f.rh].filter((q) => vis(q)).map((q) => ({ x: q.x, y: q.y }));
      let move = 0; if (lastPt && lastPt.n === pts.length) { move = pts.reduce((s, q, i) => s + dist(q, lastPt.p[i]), 0) / pts.length / sw / Math.max((t - lastPt.t) / 1000, 0.05); }
      lastPt = { t, p: pts, n: pts.length }; const h5 = hist.find((h) => t - h.t <= 500) || hist[0];   // speed over the last half second
      lastSeen = { t, y, vy: h5 && h5 !== hist[hist.length - 1] ? (y - h5.y) / Math.max((t - h5.t) / 1000, 0.05) : 0 };
      if (move < C.stillMove) { movingSince = null; if (stillSince == null) stillSince = t; }
      else { if (movingSince == null) movingSince = t; if (t - movingSince > C.jerkMs) stillSince = null; }
      // standing / sitting up again after the drop cancels it
      if (dropAt != null && !p.down && preY != null && y <= preY + 0.5 * sw) reset();
      res.posture = p;
      if (dropAt != null) {
        res.state = "dropped"; res.signals.push("fast drop");
        if (p.down) res.signals.push(p.torso != null && p.torso >= C.torsoDeg ? "lying (torso " + Math.round(p.torso) + "°)" : p.headBelow ? "head below the shoulders" : "body tilted");
      }
      res.down = p.down;
    } else {
      lastPt = null;
      // left the picture through the bottom while moving down fast: counts as a drop, and being gone counts as still
      if (dropAt == null && lastSeen && t - lastSeen.t < 800 && lastSeen.y > 0.6 && lastSeen.vy > 0.25) { dropAt = t; exited = true; preY = lastSeen.y - 0.2; }
      // the drop was already seen, then the body went out of the picture low down: same thing
      else if (dropAt != null && !exited && lastSeen && t - lastSeen.t < 1500 && lastSeen.y > 0.6) exited = true;
      if (dropAt != null && exited) { if (stillSince == null) stillSince = t; res.state = "dropped"; res.signals.push("fast drop", "left the picture at the bottom"); res.down = true; }
    }
    if (dropAt != null && t - dropAt > C.window && !fired) reset();
    const stillFor = stillSince != null && dropAt != null ? t - Math.max(stillSince, dropAt) : 0;
    res.stillFor = stillFor;
    if (dropAt != null && res.down && stillFor >= C.stillMs) {
      res.state = "fallen"; res.signals.push(`still ${Math.round(stillFor / 1000)} s`);
      if (extra.thud) res.signals.push("thud heard"); if (extra.impact) res.signals.push("device impact"); if (extra.eyesClosed) res.signals.push("eyes closed or turned up");
      res.confidence = Math.min(0.99, 0.7 + (extra.thud ? 0.1 : 0) + (extra.impact ? 0.1 : 0) + (extra.eyesClosed ? 0.08 : 0) + (stillFor > 10000 ? 0.05 : 0));
      if (!fired) { fired = true; res.fire = true; }
    }
    return res;
  }
  return { push, reset, get dropped() { return dropAt != null; } };
}

/* ───────── 2. device motion ───────── */
export function createMotionDetector(o = {}) {
  const C = { freeFall: 3, freeMs: 120, impact: 25, shakeRms: 2.5, shakeMs: 2000, win: 1500, ...o };
  let freeSince = null, lastFree = 0, buf = [], shakeSince = null, g = null;
  return {
    push({ t, ax, ay, az }) {
      const out = [], a = Math.hypot(ax, ay, az);
      if (a < C.freeFall) { if (freeSince == null) freeSince = t; } else { if (freeSince != null && t - freeSince >= C.freeMs) { lastFree = t; out.push("freefall"); } freeSince = null; }
      if (a > C.impact) { out.push("impact"); if (t - lastFree < 1000) out.push("fall"); }
      // high-pass: remove gravity with a slow average
      g = g ? { x: 0.9 * g.x + 0.1 * ax, y: 0.9 * g.y + 0.1 * ay, z: 0.9 * g.z + 0.1 * az } : { x: ax, y: ay, z: az };
      buf.push({ t, d: Math.hypot(ax - g.x, ay - g.y, az - g.z) }); buf = buf.filter((b) => t - b.t <= C.win);
      const rms = Math.sqrt(buf.reduce((s, b) => s + b.d * b.d, 0) / buf.length);
      if (rms > C.shakeRms) { if (shakeSince == null) shakeSince = t; if (t - shakeSince >= C.shakeMs) out.push("shaking"); } else shakeSince = null;
      return { events: out, rms };
    },
  };
}

/* ───────── 3. camera shake (global picture shift) ───────── */
export function profiles(gray, w, h) {
  const rows = new Float32Array(h), cols = new Float32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = gray[y * w + x]; rows[y] += v / w; cols[x] += v / h; }
  return { rows, cols };
}
function bestShift(a, b, max = 6) {
  let best = 0, err = Infinity;
  for (let s = -max; s <= max; s++) { let e = 0, n = 0; for (let i = max; i < a.length - max; i++) { const d = a[i] - b[i + s]; e += d * d; n++; } e /= n; if (e < err) { err = e; best = s; } }
  return best;
}
export function createShakeDetector(o = {}) {
  const C = { win: 2000, minAmp: 1.5, minTurns: 4, ...o };
  let prev = null, hist = [];
  return {
    push(t, prof) {
      if (!prev) { prev = prof; return { shaking: false, amp: 0 }; }
      const dx = bestShift(prev.cols, prof.cols), dy = bestShift(prev.rows, prof.rows); prev = prof;
      hist.push({ t, dx, dy }); hist = hist.filter((h) => t - h.t <= C.win);
      const turns = (k) => hist.reduce((n, h, i) => n + (i && Math.sign(h[k]) && Math.sign(hist[i - 1][k]) && Math.sign(h[k]) !== Math.sign(hist[i - 1][k]) ? 1 : 0), 0);
      const amp = hist.reduce((s, h) => s + Math.hypot(h.dx, h.dy), 0) / hist.length;
      return { shaking: amp >= C.minAmp && Math.max(turns("dx"), turns("dy")) >= C.minTurns, amp };
    },
  };
}

/* ───────── 4. fire: a bright flame-coloured patch that flickers in place ─────────
   A flame is a light source: very red, bright, with little blue (orange to yellow), and brighter than the room around
   it. Skin, wood and warm lamps have far more blue and are not light sources, so they do not count. A flame also stays
   where it is while its shape keeps changing. A moving face, an orange shirt walking past or a swaying object moves as
   a whole (its centre travels), so it does not count either. Faces and hands seen by the body model can be excluded.
   An alarm needs one such patch for ≥ 3 s. */
export const flameColour = (r, g, b) => r >= 220 && g >= 80 && r > g && b <= g * 0.7 && r - b >= 100;
export function createFireDetector(w, h, o = {}) {
  const C = { minPx: 4, maxFrac: 0.4, brighter: 40, sustainMs: 3000, lostMs: 600, link: 6, drift: 0.2, driftPx: 1.5, minChange: 0.15, ...o };
  const n = w * h; let last = new Uint8Array(n), tracks = [];
  return {
    // exclude: [{ x0, y0, x1, y1 }] in 0..1 picture coordinates (faces, hands) whose pixels are not looked at
    push(t, rgba, exclude = []) {
      const lum = new Float32Array(n), now = new Uint8Array(n);
      for (let i = 0; i < n; i++) lum[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
      const median = Float32Array.from(lum).sort()[n >> 1];
      const boxes = exclude.map((b) => [Math.floor(b.x0 * w), Math.floor(b.y0 * h), Math.ceil(b.x1 * w), Math.ceil(b.y1 * h)]);
      let flame = 0;
      for (let i = 0; i < n; i++) {
        const k = i * 4, x = i % w, y = (i / w) | 0;
        if (!flameColour(rgba[k], rgba[k + 1], rgba[k + 2]) || lum[i] < median + C.brighter) continue;
        if (boxes.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1)) continue;
        now[i] = 1; flame++;
      }
      // patches: 8-connected groups of flame pixels; for each, its size, centre and how much of it changed since last frame
      const lab = new Int32Array(n).fill(-1), blobs = [];
      for (let s = 0; s < n; s++) {
        if (!now[s] || lab[s] >= 0) continue;
        const st = [s]; lab[s] = blobs.length; let a = 0, sx = 0, sy = 0, ch = 0;
        while (st.length) {
          const i = st.pop(), x = i % w, y = (i / w) | 0; a++; sx += x; sy += y; if (!last[i]) ch++;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx, Y = y + dy, j = Y * w + X;
            if ((dx || dy) && X >= 0 && X < w && Y >= 0 && Y < h && now[j] && lab[j] < 0) { lab[j] = blobs.length; st.push(j); }
          }
        }
        blobs.push({ a, cx: sx / a, cy: sy / a, on: ch });
      }
      // pixels that went out since last frame, counted for the patch they were next to
      for (let i = 0; i < n; i++) if (last[i] && !now[i]) {
        const x = i % w, y = (i / w) | 0; let b = -1;
        for (let dy = -1; dy <= 1 && b < 0; dy++) for (let dx = -1; dx <= 1 && b < 0; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && X < w && Y >= 0 && Y < h) b = lab[Y * w + X]; }
        if (b >= 0) blobs[b].off = (blobs[b].off || 0) + 1;
      }
      last = now;
      const whole = flame / n > C.maxFrac;
      // follow each patch over time
      const big = whole ? [] : blobs.filter((b) => b.a >= C.minPx), used = new Set();
      for (const tr of tracks) {
        const p = tr.hist[tr.hist.length - 1]; let best = -1, bd = C.link;
        big.forEach((b, i) => { const d = Math.hypot(b.cx - p.cx, b.cy - p.cy); if (!used.has(i) && d < bd) { bd = d; best = i; } });
        if (best >= 0) { used.add(best); const b = big[best]; tr.hist.push({ t, a: b.a, cx: b.cx, cy: b.cy, change: (b.on + (b.off || 0)) / b.a }); tr.seen = t; }
      }
      big.forEach((b, i) => { if (!used.has(i)) tracks.push({ start: t, seen: t, hist: [{ t, a: b.a, cx: b.cx, cy: b.cy, change: 1 }] }); });
      tracks = tracks.filter((tr) => t - tr.seen <= C.lostMs);
      // a fire: a patch seen for ≥ 3 s, whose centre stayed put, while its shape kept changing
      let best = { for: 0, change: 0 };
      for (const tr of tracks) {
        while (tr.hist.length && t - tr.hist[0].t > C.sustainMs) tr.hist.shift();      // judge the last 3 s
        const H = tr.hist, m = H.length; if (m < 3) continue;
        const ma = H.reduce((s, p) => s + p.a, 0) / m, mx = H.reduce((s, p) => s + p.cx, 0) / m, my = H.reduce((s, p) => s + p.cy, 0) / m;
        const drift = Math.max(...H.map((p) => Math.hypot(p.cx - mx, p.cy - my)));
        const change = H.slice(1).reduce((s, p) => s + p.change, 0) / (m - 1);
        const ok = drift <= C.drift * Math.sqrt(ma) + C.driftPx && change >= C.minChange;
        if (!ok) { tr.start = t; continue; }     // moved as a whole, or not flickering: start counting again
        if (t - tr.start > best.for) best = { for: t - tr.start, change };
      }
      return { fire: best.for >= C.sustainMs, flameFrac: flame / n, flickerFrac: best.change, for: best.for };
    },
  };
}

/* ───────── 5. sounds ───────── */
const SOUND = {
  alarm: ["Smoke detector, smoke alarm", "Fire alarm"],          // only fire alarms: a ringtone, a microwave beep or a siren outside is not a fire
  crash: ["Smash, crash", "Glass", "Shatter", "Breaking", "Explosion", "Boom", "Crack"],
  thud: ["Thump, thud", "Thunk", "Slam", "Bang"],
  scream: ["Screaming", "Shout", "Yell"],
};
// categories: [{ categoryName, score }] from the audio classifier → the strongest score per group
export function soundGroups(categories) {
  const out = { alarm: 0, crash: 0, thud: 0, scream: 0, top: null };
  for (const c of categories || []) {
    for (const [g, names] of Object.entries(SOUND)) if (names.includes(c.categoryName)) out[g] = Math.max(out[g], c.score);
    if (!out.top || c.score > out.top.score) out.top = { name: c.categoryName, score: c.score };
  }
  return out;
}
export const SOUND_MIN = { alarm: 0.3, crash: 0.35, thud: 0.3, scream: 0.4 };

/* ───────── room fingerprint (no model needed) ─────────
   A small descriptor of a 64×48 picture: a colour histogram (hue × saturation × brightness), the colour layout on a
   4×3 grid, and edge directions per quarter. Enough to tell a few rooms apart from where the camera usually stands;
   used when the MobileNet embedder is not available. rgba: Uint8ClampedArray of w×h pixels. */
export function roomFingerprint(rgba, w = 64, h = 48) {
  const hist = new Float32Array(8 * 3 * 3), grid = new Float32Array(4 * 3 * 3), gridN = new Float32Array(12), edges = new Float32Array(4 * 8), gray = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx, s = mx ? (mx - mn) / mx : 0;
    let hu = 0; if (mx !== mn) hu = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; hu = ((hu * 60) + 360) % 360;
    hist[Math.min(7, Math.floor(hu / 45)) * 9 + Math.min(2, Math.floor(s * 3)) * 3 + Math.min(2, Math.floor(v * 3))]++;
    const c = Math.min(3, Math.floor((x / w) * 4)) + 4 * Math.min(2, Math.floor((y / h) * 3)); grid[c * 3] += r; grid[c * 3 + 1] += g; grid[c * 3 + 2] += b; gridN[c]++;
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const gx = gray[y * w + x + 1] - gray[y * w + x - 1], gy = gray[(y + 1) * w + x] - gray[(y - 1) * w + x], m = Math.hypot(gx, gy); if (m < 0.04) continue;
    const q = (x < w / 2 ? 0 : 1) + (y < h / 2 ? 0 : 2), o = Math.floor(((Math.atan2(gy, gx) + Math.PI) / (2 * Math.PI)) * 8) % 8; edges[q * 8 + o] += m;
  }
  const norm = (a) => { const s = Math.hypot(...a) || 1; return Array.from(a, (x) => x / s); };
  for (let c = 0; c < 12; c++) for (let k = 0; k < 3; k++) grid[c * 3 + k] /= gridN[c] || 1;
  return [...norm(hist), ...norm(grid).map((x) => x * 0.8), ...norm(edges).map((x) => x * 0.8)];
}

/* ───────── room recognition (few-shot, by image embeddings) ───────── */
export function cosine(a, b) { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / (Math.sqrt(na * nb) || 1); }
// rooms: [{ name, embs: [[...], ...] }] → { name, score } of the best match, or null under the threshold
export function matchRoom(emb, rooms, min = 0.6) {
  let best = null;
  for (const r of rooms || []) for (const e of r.embs) { const s = cosine(emb, e); if (!best || s > best.score) best = { name: r.name, score: s }; }
  return best && best.score >= min ? best : best ? { name: null, closest: best.name, score: best.score } : null;
}
