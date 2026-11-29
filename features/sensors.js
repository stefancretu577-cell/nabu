/* Sensor adapters. Every data source (the simulated smart garment, the body scanner, later a real device) implements the
   same small interface, so the body map and the digital twin never need to know where the numbers come from:

     { id, name, kind, simulated, channels: [...], start(onSample) → stop(), scenario?(name) }

   onSample receives { at, ...numbers } once a second (or once per scan for the scanner).
   To plug in a real device, write an adapter (for example over Web Bluetooth or a vendor SDK) and call
   NABU_FEATURES.sensors.register(adapter). All values here are SIMULATED.

   Privacy: raw samples, ECG traces and raw scans stay on the device (localStorage "nabu.scans.raw" holds the last raw
   scan). Only daily summaries go into the synced state: S.sensorDays and S.twin. */
const registry = new Map();
export const register = (a) => { registry.set(a.id, a); window.dispatchEvent(new CustomEvent("nabu:sensors")); return a; };
export const list = () => [...registry.values()];
export const get = (id) => registry.get(id);

function noise(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5); }

/* Smart garment, after Astroskin (Carré Technologies; tested on the ISS by the Canadian Space Agency):
   ECG, heart rate, breathing rate, SpO2 (forehead), skin temperature, forehead temperature, 3-axis motion → posture. */
export function smartGarment(getState) {
  let timer = null, scen = "normal", t = 0;
  const rnd = noise(Date.now());
  const SC = {
    normal: { hr: 0, br: 0, spo2: 0, skin: 0, fore: 0 },
    stress: { hr: 22, br: 6, spo2: 0, skin: -0.4, fore: 0.1 },
    fever: { hr: 18, br: 4, spo2: -1, skin: 1.4, fore: 1.6 },
    hypoxia: { hr: 15, br: 8, spo2: -7, skin: 0, fore: 0 },
    workout: { hr: 55, br: 16, spo2: -1, skin: 0.8, fore: 0.6 },
  };
  return {
    id: "garment", name: "Smart garment (Astroskin-style)", kind: "garment", simulated: true,
    channels: ["hr", "br", "spo2", "skinT", "foreT", "ecg", "posture", "motion"],
    scenario(name) { if (SC[name]) scen = name; return scen; }, get current() { return scen; },
    start(onSample) {
      const tick = () => {
        t++; const S = getState() || {}, d = S.day || 1, sc = SC[scen];
        const fatigue = Math.min(1, ((S.bgFatigue || []).slice(-1)[0]?.perclos || 6) / 25);
        const hr = 64 + 4 * fatigue + sc.hr + 3 * Math.sin(t / 9) + 2 * rnd();
        const ecg = Array.from({ length: 60 }, (_, i) => { const ph = ((i / 60) * (hr / 60) * 2 + t * 0.37) % 1; return ph < 0.04 ? 1 : ph < 0.07 ? -0.35 : ph > 0.25 && ph < 0.33 ? 0.22 : 0.03 * Math.sin(i) ; });
        const tilt = scen === "workout" ? 25 + 20 * Math.sin(t / 2) : 4 + 3 * rnd() + (t % 300 > 280 ? 40 : 0);
        onSample({ at: Date.now(), hr: Math.round(hr), br: Math.round(14 + sc.br + 1.5 * Math.sin(t / 7) + rnd()), spo2: Math.round(Math.min(100, 97.5 + sc.spo2 + 0.6 * rnd())),
          skinT: Math.round((33.2 + sc.skin + 0.15 * Math.sin(d) + 0.1 * rnd()) * 10) / 10, foreT: Math.round((36.6 + sc.fore + 0.1 * rnd()) * 10) / 10,
          ecg, tilt: Math.round(tilt), posture: tilt > 35 ? "bent" : tilt > 15 ? "leaning" : "upright", motion: Math.round((scen === "workout" ? 1.4 : 0.08 + 0.05 * Math.abs(rnd())) * 100) / 100 });
      };
      tick(); timer = setInterval(tick, 1000); return () => { clearInterval(timer); timer = null; };
    },
  };
}

/* Body scanner: a 3D optical scan every 14 days (plus one pre-flight), after the 3D body-scan studies proposed for
   long missions. The raw scan is a point cloud that stays on the device; the summary has body composition, fluid shift,
   posture and two girths. The model: slow lean-mass and bone loss that exercise slows down, a headward fluid shift early
   in the mission that partly settles, and a small spine lengthening in low gravity. */
export function bodyScanner(getState) {
  return {
    id: "scanner", name: "3D body scanner", kind: "scan", simulated: true, every: 14,
    channels: ["lean", "fat", "bmd", "fluidShift", "spine", "calf", "waist"],
    scanFor(day, exerciseDays = 0) {
      const r = noise(day * 97 + 13), w = Math.max(0, day) / 180, ex = Math.min(1, exerciseDays / Math.max(1, day * 0.6));
      const lean = 58.2 - 2.6 * w * (1 - 0.6 * ex) + 0.15 * r(), fat = 17.5 + 0.8 * w * (1 - 0.5 * ex) + 0.15 * r();
      const bmd = 1.21 * (1 - 0.06 * w * (1 - 0.5 * ex)) + 0.004 * r();
      const fluid = day <= 0 ? 0 : 6.5 * Math.exp(-day / 40) + 2 + 0.3 * r();     // % of fluid moved toward the head
      const spine = day <= 0 ? 0 : 1.6 * (1 - Math.exp(-day / 10)) + 0.1 * r();   // cm longer than pre-flight
      return { day, lean: Math.round(lean * 10) / 10, fat: Math.round(fat * 10) / 10, bmd: Math.round(bmd * 1000) / 1000, fluidShift: Math.round(fluid * 10) / 10,
        spine: Math.round(spine * 10) / 10, calf: Math.round((37.5 - 1.8 * w * (1 - 0.5 * ex) - fluid * 0.08 + 0.1 * r()) * 10) / 10, waist: Math.round((84 + 0.6 * w + 0.2 * r()) * 10) / 10 };
    },
    // the raw point cloud: a body-like cylinder stack, regenerated from the summary (stays on the device)
    rawFor(sum) { const pts = []; const r = noise(sum.day + 7); for (let i = 0; i < 1500; i++) { const y = r() + 0.5, a = r() * Math.PI * 2, rad = 0.12 + 0.05 * Math.sin(y * 9) + (sum.waist - 84) * 0.002; pts.push([+(rad * Math.cos(a)).toFixed(3), +y.toFixed(3), +(rad * Math.sin(a)).toFixed(3)]); } return pts; },
    start() { return () => {}; },
  };
}

// status of a live value: 0 steady, 1 watch, 2 act (simple demo thresholds, "trend and flag, not diagnosis")
export const LIMITS = {
  hr: (v) => (v > 120 || v < 40 ? 2 : v > 95 || v < 48 ? 1 : 0),
  br: (v) => (v > 28 || v < 8 ? 2 : v > 22 ? 1 : 0),
  spo2: (v) => (v < 90 ? 2 : v < 94 ? 1 : 0),
  skinT: (v) => (v > 35.5 || v < 30 ? 1 : 0),
  foreT: (v) => (v >= 38 ? 2 : v >= 37.4 ? 1 : 0),
  tilt: (v) => (v > 35 ? 1 : 0),
};
