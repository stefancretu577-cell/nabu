/* What may leave the astronaut's device. Every key the live link sends goes through one of these filters, which copy
   only the listed fields and drop everything else. Numbers stay numbers, booleans stay booleans, and the few strings
   allowed are labels made by the app (room names, test names, "Mood check-in · …"), cut to a short length.
   Nothing the astronaut types is ever sent: no journal text, no questionnaire answers, no notes.
   The exceptions are emergencies (nabu.crew.msg, kinds "incap" and "hazard"): one small still of the last position, and a
   short clip sent separately (NABU_SYNC.sendClip), only when the astronaut does not answer "Are you OK?" after a suspected
   faint or fall, or when fire, a crash or strong shaking is detected. See PRIVACY.md.

   Used by sync.js in the browser and by tools/privacy-test.js in tests. */
(function (root) {
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v) => (typeof v === "boolean" ? v : null);
  const str = (v, n = 80) => (typeof v === "string" ? v.slice(0, n) : null);
  const oneOf = (v, list) => (list.includes(v) ? v : null);
  const arr = (v, f, max = 200) => (Array.isArray(v) ? v.slice(-max).map(f).filter((x) => x != null) : []);
  const obj = (v, f) => (v && typeof v === "object" && !Array.isArray(v) ? f(v) : null);
  const pick = (o, spec) => { const out = {}; for (const k in spec) { const v = spec[k](o[k]); if (v != null) out[k] = v; } return out; };
  const n = num, b = bool, s = (len) => (v) => str(v, len);

  // mission data → the console's dashboard (nabu.en.v2)
  const pvt = (x) => obj(x, (o) => pick(o, { day: n, ms: n, lapses: n, pre: b }));
  const cog = (v) => obj(v, (o) => { const out = {}; for (const k of Object.keys(o).slice(0, 12)) { const val = str(o[k], 40); if (val != null) out[str(k, 40)] = val; } return out; });
  const testPvt = (v) => obj(v, (o) => pick(o, { meanRT: n, lapses: n, lapses500: n, falseStarts: n, trials: n }));
  const row = (r) => (Array.isArray(r) ? [str(r[0], 40) ?? "", str(r[1], 120) ?? ""] : null);
  const psy = (x) => obj(x, (o) => pick(o, {
    day: n, at: s(40), status: s(40), level: s(20), simulated: b, perclos: n, perclosMax: n, blinks: n, slow: n,
    baseline: (v) => obj(v, (q) => pick(q, { sessions: n, mean: n, sd: n, z: n, basis: s(40) })),
    perPhase: (v) => arr(v, (p) => obj(p, (q) => pick(q, { phase: s(40), perclos: n, valid: b, durS: n })), 30),
    kss: n, sp: n, tlx: n, index: n, verdict: s(60), incomplete: b, pvt: testPvt, cog, rows: (v) => arr(v, row, 12),
    selfTired: b, objTired: b, validPct: n, issues: (v) => arr(v, s(30), 12),
    framing: (v) => obj(v, (q) => pick(q, { out: n, suspensions: (w) => arr(w, (x) => obj(x, (y) => pick(y, { atS: n, rtMs: n, teamNotified: b })), 20) })),
    durationS: n,
  }));
  const activity = (x) => obj(x, (o) => pick(o, { day: n, at: n, kind: s(20), text: s(160), lv: (v) => oneOf(v, ["ok", "warn", "bad"]) }));
  const mood = (x) => obj(x, (o) => pick(o, { day: n, sleep: n, energy: n, stress: n, mood: n, connect: n }));
  const fatigue = (x) => obj(x, (o) => pick(o, { day: n, at: s(40), perclos: n, blinks: n, slow: n, minutes: n }));
  const CATS = ["self", "others", "ship", "medical", "distress"];
  const flag = (x) => obj(x, (o) => ({ ...pick(o, { to: s(40), at: n, category: (v) => oneOf(v, CATS), level: n, day: n, source: s(20), flaggedSegments: n, of: n, consent: s(60) }), text: "not included" }));
  const scanLog = (x) => obj(x, (o) => pick(o, { day: n, at: n, source: s(20), segs: n }));
  // features/: every value a number, an id from a fixed list, or an aggregate
  const TASK = ["nback", "attention", "spatial", "risk", "emotion", "reasoning", "tracking", "tapping"];
  const cogRow = (x) => obj(x, (o) => { const t = oneOf(o.t, TASK); if (!t || num(o.v) == null) return null; const r = { t }; for (const k of ["day", "v", "hits", "falseAlarms", "misses", "accuracy", "rt", "interference", "bursts", "points", "samples", "mt"]) if (num(o[k]) != null) r[k] = o[k]; return r; });
  const cogSum = (x) => obj(x, (o) => pick(o, { id: (v) => oneOf(v, ["pvt", "memory", ...TASK]), level: n, ready: b, base: n, now: n, z: n }));
  const sleepRow = (x) => obj(x, (o) => pick(o, { day: n, bed: n, wake: n, dur: n, q: n, nap: n }));
  const workRow = (x) => obj(x, (o) => pick(o, { day: n, hours: n, tlx: n }));
  const crewDay = (x) => obj(x, (o) => (o.hidden ? { day: num(o.day), hidden: true } : pick(o, { day: n, n: n, coh: n, cohSd: n, sup: n, tension: n })));
  // only the crew aggregate leaves, and only for days with ≥3 answers; the astronaut's own answers (S.crewCheck) never do
  const crew = (v) => obj(v, (o) => ({ ...pick(o, { level: n, base: n, now: n }), days: arr(o.days, (d) => { const c = crewDay(d); return c && !c.hidden && (c.n ?? 0) < 3 ? { day: c.day, hidden: true } : c; }, 30) }));
  const sensorDay = (x) => obj(x, (o) => pick(o, { day: n, pre: b, restHr: n, hrv: n, br: n, spo2: n, skinT: n, foreT: n, activeMin: n }));
  const twinRow = (x) => obj(x, (o) => pick(o, { day: n, pre: b, lean: n, fat: n, bmd: n, fluidShift: n, spine: n, calf: n, waist: n }));
  const twinSum = (x) => obj(x, (o) => pick(o, { k: s(20), level: n, base: n, last: n }));
  const cmRow = (x) => obj(x, (o) => { const kind = oneOf(o.kind, ["breath", "light", "pst", "cbt", "exercise"]); return kind ? { kind, ...pick(o, { day: n, why: (v) => oneOf(v, ["cognition", "sleep", "crew", "stress", "body", "any"]), before: n, after: n }) } : null; });
  function state(S) {
    if (!S || typeof S !== "object") return null;
    return {
      day: num(S.day), pvt: arr(S.pvt, pvt, 120), psy: arr(S.psy, psy, 60), activity: arr(S.activity, activity, 200), mood: arr(S.mood, mood, 200),
      bgFatigue: arr(S.bgFatigue, fatigue, 120), guard: S.guard ? { sent: arr(S.guard.sent, flag, 100), scans: arr(S.guard.scans, scanLog, 300) } : undefined,
      memory: arr(S.memory, (x) => obj(x, (o) => pick(o, { day: n, span: n, pre: b })), 120),
      cog: arr(S.cog, cogRow, 400), cogSum: arr(S.cogSum, cogSum, 12), sleepLog: arr(S.sleepLog, sleepRow, 60), workload: arr(S.workload, workRow, 60),
      crew: crew(S.crew) || undefined, sensorDays: arr(S.sensorDays, sensorDay, 60), twin: arr(S.twin, twinRow, 20), twinSum: arr(S.twinSum, twinSum, 16), cm: arr(S.cm, cmRow, 100),
    };
  }

  // heartbeat (nabu.live): where the astronaut is in the app, and the live eye readout as numbers
  const eyes = (v) => obj(v, (o) => pick(o, { face: b, closure: n, minutePerclos: n, minuteValidPct: n, slowThisMinute: n, blinksThisMinute: n, minuteSec: n }));
  const live = (x) => obj(x, (o) => pick(o, { at: n, camera: b, where: s(60), day: n, coins: n, panel: s(60), eyes }));

  // answers to the psychologist's notes (nabu.inbox.replies): which button was pressed, nothing typed
  const replies = (v) => arr(v, (x) => obj(x, (o) => {
    const r = pick(o, { id: s(60), reply: (w) => oneOf(w, ["accepted", "later", "read"]), at: n });
    return r.id && r.reply ? r : null;
  }), 100);

  // emergency message (nabu.crew.msg): the reason and place are made by the app; the still only for a real no-answer
  const MAX_STILL = 200000;
  function crewMsg(x) {
    return obj(x, (o) => {
      const kind = oneOf(o.kind, ["incap", "cancel", "hazard"]); if (!kind) return null;
      const m = pick(o, { reason: s(200), why: s(160), where: s(60), from: s(60), module: s(40), t: n, id: s(60), fromId: s(20),
        event: (v) => oneOf(v, ["faint", "fall", "fire", "crash", "shaking", "impact"]), room: s(40), roomScore: n, confidence: n,
        signals: (v) => arr(v, s(60), 8), clipId: (v) => (typeof v === "string" && /^[A-Za-z0-9]{6,40}$/.test(v) ? v : null) });
      m.kind = kind;
      // the still of the last position: only with an alarm (no answer to "Are you OK?", or fire / crash / shaking)
      const still = o.snapshot;
      if ((kind === "incap" || kind === "hazard") && typeof still === "string" && still.startsWith("data:image/jpeg;base64,") && still.length <= MAX_STILL) m.snapshot = still;
      return m;
    });
  }

  // messages from the psychologist to the astronaut (nabu.inbox, console side): the psychologist's own words
  const inbox = (v) => arr(v, (x) => obj(x, (o) => pick(o, { id: s(60), to: s(40), kind: s(20), text: s(1000), at: n, from: s(60) })), 100);

  const F = { state, live, replies, crewMsg, inbox };
  // which filter each side applies to each key it sends
  F.OUT = { a: { "nabu.en.v2": state, "nabu.live": live, "nabu.inbox.replies": replies, "nabu.crew.msg": crewMsg }, d: { "nabu.inbox": inbox } };
  root.NABU_SYNC_FILTER = F;
  if (typeof module !== "undefined" && module.exports) module.exports = F;
})(typeof window !== "undefined" ? window : globalThis);
