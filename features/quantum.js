/* CONCEPT · SIMULATED DATA. A "future sensors" plug-in: quantum sensors that could fit in a habitat.
   - OPM-MEG: optically pumped magnetometers in a wearable helmet measure the brain's magnetic fields without the
     cryogenics of classic MEG (Boto et al., Nature 2018). Here a simulated map of alpha (8–12 Hz) and theta (4–7 Hz)
     power over 24 helmet sensors gives an "attention" and a "fatigue" index: more frontal theta and posterior alpha with
     fatigue, as in the drowsiness literature.
   - Magnetocardiography (MCG): the heart's magnetic field, measured with the same kind of sensor.
   None of this is a real measurement. It is a plug-in on the same sensor interface as the garment (features/sensors.js),
   to show where such a device would fit. */
import { L } from "./i18n.js";

// 24 helmet sensor positions on a top view of the head (x, y in 0–100), front at the top
export const OPM_SITES = Array.from({ length: 24 }, (_, i) => {
  const ring = i < 8 ? 0 : i < 18 ? 1 : 2, k = ring === 0 ? i : ring === 1 ? i - 8 : i - 18, n = [8, 10, 6][ring], rad = [40, 27, 12][ring];
  const a = (k / n) * Math.PI * 2 - Math.PI / 2; return { x: 50 + rad * Math.cos(a), y: 52 + rad * Math.sin(a) * 1.08 };
});
export function quantumSensor(getState) {
  let timer = null, t = 0;
  return {
    id: "opm", name: "OPM-MEG helmet + MCG (concept)", kind: "concept", simulated: true, concept: true, channels: ["alpha", "theta", "attention", "fatigue", "mcg"],
    start(onSample) {
      const tick = () => {
        t++; const S = getState() || {}, f = Math.min(1, ((S.bgFatigue || []).slice(-1)[0]?.perclos || 6) / 22);
        const sites = OPM_SITES.map((p, i) => {
          const front = (52 - p.y) / 45, back = -front;
          const theta = 0.3 + 0.45 * f * Math.max(0, front) + 0.08 * Math.sin(t / 3 + i);
          const alpha = 0.35 + 0.4 * f * Math.max(0, back) + 0.12 * Math.sin(t / 4 + i * 0.7) - 0.15 * (1 - f) * Math.max(0, front);
          return { theta: Math.max(0, Math.min(1, theta)), alpha: Math.max(0, Math.min(1, alpha)) };
        });
        const th = sites.reduce((s, x) => s + x.theta, 0) / sites.length, al = sites.reduce((s, x) => s + x.alpha, 0) / sites.length;
        const mcg = Array.from({ length: 60 }, (_, i) => { const ph = ((i / 60) * 2.2 + t * 0.41) % 1; return ph < 0.05 ? 0.9 : ph > 0.28 && ph < 0.36 ? 0.3 : 0.02; });
        onSample({ at: Date.now(), sites, attention: Math.round(100 * (1 - 0.6 * th - 0.4 * al + 0.3)), fatigue: Math.round(100 * Math.min(1, 0.55 * th + 0.45 * al)), mcg });
      };
      tick(); timer = setInterval(tick, 1000); return () => clearInterval(timer);
    },
  };
}
const heat = (v) => `hsl(${Math.round(220 - 200 * v)} 85% ${Math.round(42 + 14 * v)}%)`;
export function brainMapSVG(sample, band = "theta") {
  if (!sample) return "";
  return `<figure class="nf-brain"><div class="nf-concept">${L("Concept · simulated data", "Concept · date simulate")}</div>
    <svg viewBox="0 0 100 106" role="img" aria-label="${L("Simulated brain activity map", "Hartă simulată a activității cerebrale")}">
      <defs>${sample.sites.map((s, i) => `<radialGradient id="q${i}"><stop offset="0" stop-color="${heat(s[band])}" stop-opacity=".95"/><stop offset="1" stop-color="${heat(s[band])}" stop-opacity="0"/></radialGradient>`).join("")}</defs>
      <ellipse cx="50" cy="54" rx="44" ry="48" class="head"/><path d="M44 7 L50 0 L56 7" class="nose"/>
      ${OPM_SITES.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="13" fill="url(#q${i})"/>`).join("")}
      ${OPM_SITES.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="1.4" class="site"/>`).join("")}
    </svg><figcaption>${band === "theta" ? L("Theta power (4–7 Hz), top view, front up", "Putere theta (4–7 Hz), vedere de sus, fața în sus") : L("Alpha power (8–12 Hz)", "Putere alpha (8–12 Hz)")}
      · ${L("attention", "atenție")} <b>${sample.attention}</b> · ${L("fatigue", "oboseală")} <b>${sample.fatigue}</b></figcaption></figure>`;
}
export function traceSVG(arr, cls = "", w = 240, h = 46) {
  if (!arr) return ""; const pts = arr.map((v, i) => `${(i / (arr.length - 1)) * w},${h / 2 - v * (h / 2 - 3)}`).join(" ");
  return `<svg class="nf-trace ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}
