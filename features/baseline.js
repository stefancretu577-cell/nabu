/* Personal baseline and drift. Every measure is compared with the astronaut's own first sessions, never with
   population norms. Pure functions: no DOM, no storage. Tested by tools/baseline-test.js.

   baseline(): mean and spread of the first n sessions (pre-flight ones first when there are any).
   drift():    exponentially weighted moving average (EWMA) of the sessions after the baseline, expressed as a z-score
               against the baseline. The sign is turned so that a positive "adverse z" always means "worse than usual":
               dir = +1 when higher is better (accuracy), -1 when lower is better (reaction time), 0 when any change
               counts (risk taking).
   Levels: 0 steady · 1 watch (adverse z ≥ 1.5) · 2 act (adverse z ≥ 2.5, or ≥ 1.5 for 3 sessions in a row). */

export const DRIFT = { n: 3, lambda: 0.35, watch: 1.5, act: 2.5, minRel: 0.05 };

export function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; }
export function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); }

// series: [{ v, pre? }] in time order. Returns null until there are n values.
export function baseline(series, n = DRIFT.n, minSd = 0) {
  const pre = series.filter((x) => x.pre), pool = pre.length >= n ? pre : [...pre, ...series.filter((x) => !x.pre)].slice(0, n);
  if (pool.length < n) return null;
  const vals = pool.map((x) => x.v), m = mean(vals);
  // a floor on the spread, so three very similar first sessions don't make every later wobble look like drift
  const s = Math.max(sd(vals), Math.abs(m) * DRIFT.minRel, minSd);
  return { mean: m, sd: s, n: pool.length, used: new Set(pool) };
}

export function drift(series, { dir = 1, n = DRIFT.n, lambda = DRIFT.lambda, minSd = 0 } = {}) {
  const b = baseline(series, n, minSd);
  if (!b) return { ready: false, need: n - series.length, level: 0 };
  const after = series.filter((x) => !b.used.has(x));
  let ew = b.mean, streak = 0, maxStreak = 0; const path = [];
  for (const x of after) {
    ew = lambda * x.v + (1 - lambda) * ew;
    const z = (ew - b.mean) / b.sd, adverse = dir === 0 ? Math.abs(z) : -dir * z;
    streak = adverse >= DRIFT.watch ? streak + 1 : 0; maxStreak = Math.max(maxStreak, streak);
    path.push({ ewma: ew, z, adverse });
  }
  const last = path[path.length - 1] || { ewma: b.mean, z: 0, adverse: 0 };
  const level = last.adverse >= DRIFT.act || streak >= 3 ? 2 : last.adverse >= DRIFT.watch ? 1 : 0;
  return { ready: true, base: { mean: b.mean, sd: b.sd, n: b.n }, ewma: last.ewma, z: last.z, adverse: last.adverse, level, streak, sessions: after.length, path };
}

export const LEVEL_NAME = ["steady", "watch", "act"];
