/* Body map and digital twin (Health console). SIMULATED wearable data through the sensor adapters (features/sensors.js).
   Body map: regions coloured from the live feed. Head from the forehead sensor (temperature, SpO2), chest from ECG and
   breathing, trunk from posture and motion (accelerometer), arms and legs from skin temperature.
   Digital twin: a 3D body scan every 14 days plus daily sensor summaries, shown as trends against the astronaut's own
   pre-flight baseline. Always "trend and flag, not diagnosis".
   Raw data (samples, ECG, raw scan point cloud) stays on the device; only summaries are synced (S.sensorDays, S.twin). */
import { L } from "./i18n.js";
import { drift } from "./baseline.js";
import * as sensors from "./sensors.js";
import { brainMapSVG, traceSVG } from "./quantum.js";
import { sparkSVG } from "./cognition.js";

const A = () => window.NABU_APP;
const ST = () => [L("steady", "stabil"), L("watch", "atenție"), L("act", "acționează")];
const noise = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5); };
const r1 = (x) => Math.round(x * 10) / 10;

/* ───────── daily summaries and scans (filled in lazily, deterministic per day) ───────── */
function sensorDayFor(S, day) {
  const r = noise(day * 31 + 5), f = Math.min(1, (((S.bgFatigue || []).find((x) => x.day === day) || {}).perclos || 6) / 25);
  const ex = (S.exerciseLog || []).some((l) => l.day === day);
  return { day, pre: day <= 0, restHr: Math.round(58 + 3 * f + (day > 0 ? 2 * Math.min(1, day / 90) : 0) + 2 * r()), hrv: Math.round(62 - 10 * f + 5 * r()), br: Math.round(13 + r() * 2),
    spo2: Math.round((97.6 + 0.6 * r()) * 10) / 10, skinT: r1(33.2 + 0.3 * r()), foreT: r1(36.6 + 0.15 * r()), activeMin: Math.round((ex ? 55 : 20) + 15 * r()) };
}
export function ensureData(S) {
  const have = new Set((S.sensorDays || []).map((x) => x.day)); S.sensorDays ||= [];
  for (let d = Math.max(-3, S.day - 60); d <= S.day; d++) if (d !== 0 && !have.has(d)) S.sensorDays.push(sensorDayFor(S, d));
  S.sensorDays.sort((a, b) => a.day - b.day); S.sensorDays = S.sensorDays.slice(-80);
  const sc = sensors.get("scanner"); S.twin ||= [];
  const days = [-7, ...Array.from({ length: Math.floor(S.day / sc.every) }, (_, k) => (k + 1) * sc.every)];
  const exDays = new Set((S.exerciseLog || []).map((l) => l.day)).size;
  let added = null;
  for (const d of days) if (!S.twin.some((x) => x.day === d)) { added = { ...sc.scanFor(d, exDays), pre: d < 0 }; S.twin.push(added); }
  S.twin.sort((a, b) => a.day - b.day);
  if (added) try { localStorage.setItem("nabu.scans.raw", JSON.stringify({ day: added.day, points: sc.rawFor(added) })); } catch {}   // raw scan: this device only
}

/* ───────── the body map ───────── */
const REG = {
  head: `<circle cx="100" cy="38" r="24"/>`,
  chest: `<path d="M64 74 Q100 62 136 74 L134 128 Q100 136 66 128 Z"/>`,
  trunk: `<path d="M66 130 Q100 138 134 130 L130 190 Q100 200 70 190 Z"/>`,
  armL: `<path d="M62 76 Q48 80 44 100 L34 170 Q36 180 44 178 L56 110 Q60 96 66 92 Z"/>`,
  armR: `<path d="M138 76 Q152 80 156 100 L166 170 Q164 180 156 178 L144 110 Q140 96 134 92 Z"/>`,
  legL: `<path d="M72 192 Q86 200 98 198 L94 300 Q88 310 80 306 L74 250 Z"/>`,
  legR: `<path d="M128 192 Q114 200 102 198 L106 300 Q112 310 120 306 L126 250 Z"/>`,
};
function regionStatus(s) {
  const lim = sensors.LIMITS, m = (...v) => Math.max(...v);
  return { head: m(lim.foreT(s.foreT), lim.spo2(s.spo2)), chest: m(lim.hr(s.hr), lim.br(s.br)), trunk: lim.tilt(s.tilt), armL: lim.skinT(s.skinT), armR: lim.skinT(s.skinT), legL: lim.skinT(s.skinT), legR: lim.skinT(s.skinT) };
}
function bodySVG(s) {
  const st = regionStatus(s);
  return `<svg class="nf-body" viewBox="0 0 200 320" role="img" aria-label="${L("Body map coloured by sensor status", "Harta corpului colorată după starea senzorilor")}">
    ${Object.entries(REG).map(([k, p]) => `<g class="rg st${st[k]}" data-reg="${k}" tabindex="0" role="button" aria-label="${k}: ${ST()[st[k]]}">${p}</g>`).join("")}
    <line x1="100" y1="64" x2="${100 + Math.sin((s.tilt * Math.PI) / 180) * 120}" y2="${64 + Math.cos((s.tilt * Math.PI) / 180) * 120}" class="spine"/>
  </svg>`;
}
const regInfo = (k, s) => ({
  head: [L("Head · forehead sensor", "Cap · senzorul de pe frunte"), `${L("Forehead temperature", "Temperatura frunții")} <b>${s.foreT} °C</b> · SpO₂ <b>${s.spo2}%</b>`],
  chest: [L("Chest · ECG and breathing", "Piept · ECG și respirație"), `${L("Heart rate", "Puls")} <b>${s.hr}/min</b> · ${L("breathing", "respirație")} <b>${s.br}/min</b>`],
  trunk: [L("Trunk · posture and motion", "Trunchi · postură și mișcare"), `${L("Tilt", "Înclinare")} <b>${s.tilt}°</b> (${s.posture}) · ${L("motion", "mișcare")} <b>${s.motion} g</b>`],
}[k] || [L("Limbs · skin temperature", "Membre · temperatura pielii"), `${L("Skin temperature", "Temperatura pielii")} <b>${s.skinT} °C</b>`]);

let stopFeeds = [];
export function openBodyMap(push) {
  const app = A(); ensureData(app.S); app.save();
  (push ? app.sub : app.openPanel)(L("Body map & digital twin", "Harta corpului și geamănul digital"), render, { wide: true });
}
function render(b) {
  const app = A(), S = app.S;
  stopFeeds.forEach((f) => f()); stopFeeds = [];
  let live = null, brain = null, sel = "chest", band = "theta";
  const showBrain = localStorage.getItem("nabu.concept") === "on";
  b.innerHTML = `<div class="nf-note">${L("All sensor data here is simulated. Trend and flag, not diagnosis.", "Toate datele senzorilor sunt simulate. Tendință și semnal, nu diagnostic.")} <span class="pill private">${L("Raw data stays on this device", "Datele brute rămân pe acest dispozitiv")}</span></div>
    <div class="nf-bodywrap">
      <div class="card nf-bodycard"><h3>${L("Live · smart garment", "Live · tricou inteligent")}</h3><div id="bm-svg"></div>
        <div class="nf-seg" role="group" aria-label="${L("Demo scenario", "Scenariu demo")}">${["normal", "stress", "workout", "fever", "hypoxia"].map((k) => `<button data-sc="${k}">${{ normal: L("Normal", "Normal"), stress: L("Stress", "Stres"), workout: L("Workout", "Antrenament"), fever: L("Fever", "Febră"), hypoxia: L("Low O₂", "O₂ scăzut") }[k]}</button>`).join("")}</div></div>
      <div class="card"><h3 id="bm-rt"></h3><p id="bm-rv"></p><div id="bm-ecg"></div>
        <div class="nf-kpis" id="bm-k"></div>
        <label class="nf-switch"><input type="checkbox" id="bm-q" ${showBrain ? "checked" : ""}> ${L("Show future sensors (concept: OPM-MEG brain map, MCG)", "Arată senzori viitori (concept: hartă MEG-OPM, MCG)")}</label>
        <div id="bm-brain"></div></div>
    </div>
    <div class="card"><h3>${L("Digital twin · trends against your pre-flight baseline", "Geamăn digital · tendințe față de baza ta dinainte de zbor")}</h3>
      <p class="muted small">${L("3D body scan every 14 days (one before flight) + daily sensor summaries. The band is your usual range.", "Scanare 3D a corpului la 14 zile (una înainte de zbor) + rezumate zilnice ale senzorilor. Banda este intervalul tău obișnuit.")}</p>
      <div id="bm-twin"></div></div>`;
  const paint = () => {
    if (!live) return;
    b.querySelector("#bm-svg").innerHTML = bodySVG(live);
    b.querySelectorAll("[data-reg]").forEach((g) => { g.onclick = () => { sel = g.dataset.reg; paint(); }; g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel = g.dataset.reg; paint(); } }; });
    const [t, v] = regInfo(sel, live); b.querySelector("#bm-rt").textContent = t; b.querySelector("#bm-rv").innerHTML = v;
    b.querySelector("#bm-ecg").innerHTML = sel === "chest" ? `<div class="small muted">ECG</div>${traceSVG(live.ecg, "ecg")}` : "";
    b.querySelector("#bm-k").innerHTML = [["hr", "/min", L("heart rate", "puls")], ["br", "/min", L("breathing", "respirație")], ["spo2", "%", "SpO₂"], ["skinT", "°C", L("skin", "piele")], ["foreT", "°C", L("forehead", "frunte")], ["tilt", "°", L("tilt", "înclinare")]]
      .map(([k, u, n]) => `<div class="st${(sensors.LIMITS[k] || (() => 0))(live[k])}"><b>${live[k]}${u}</b><span>${n}</span></div>`).join("");
    const bb = b.querySelector("#bm-brain");
    bb.innerHTML = brain ? `<div class="nf-seg">${["theta", "alpha"].map((x) => `<button class="${band === x ? "on" : ""}" data-band="${x}">${x}</button>`).join("")}</div>${brainMapSVG(brain, band)}<div class="small muted">MCG · ${L("concept", "concept")}</div>${traceSVG(brain.mcg, "mcg")}` : "";
    bb.querySelectorAll("[data-band]").forEach((x) => (x.onclick = () => { band = x.dataset.band; paint(); }));
    const g = sensors.get("garment"); b.querySelectorAll("[data-sc]").forEach((x) => x.classList.toggle("on", g.current === x.dataset.sc));
  };
  const g = sensors.get("garment");
  stopFeeds.push(g.start((s) => { live = s; paint(); }));
  const startBrain = () => { const q = sensors.get("opm"); if (q) stopFeeds.push(q.start((s) => { brain = s; paint(); })); };
  if (showBrain) startBrain();
  b.querySelector("#bm-q").onchange = (e) => { localStorage.setItem("nabu.concept", e.target.checked ? "on" : "off"); if (e.target.checked) startBrain(); else { brain = null; render(b); } };
  b.querySelectorAll("[data-sc]").forEach((x) => (x.onclick = () => { g.scenario(x.dataset.sc); paint(); }));
  app.setCleanup(() => { stopFeeds.forEach((f) => f()); stopFeeds = []; });
  b.querySelector("#bm-twin").innerHTML = twinHTML(S);
}
export const TWIN_MEASURES = [
  { k: "lean", n: ["Lean mass", "Masă slabă"], u: "kg", dir: 1, src: "twin", minSd: 0.3 },
  { k: "fat", n: ["Body fat", "Grăsime"], u: "%", dir: -1, src: "twin", minSd: 0.3 },
  { k: "bmd", n: ["Bone density (proxy)", "Densitate osoasă (aprox.)"], u: "g/cm²", dir: 1, src: "twin", minSd: 0.008 },
  { k: "fluidShift", n: ["Headward fluid shift", "Deplasare de fluide spre cap"], u: "%", dir: -1, src: "twin", minSd: 0.8 },
  { k: "spine", n: ["Spine lengthening", "Alungirea coloanei"], u: "cm", dir: -1, src: "twin", minSd: 0.3 },
  { k: "calf", n: ["Calf girth", "Circumferința gambei"], u: "cm", dir: 1, src: "twin", minSd: 0.3 },
  { k: "restHr", n: ["Resting heart rate", "Puls în repaus"], u: "/min", dir: -1, src: "day", minSd: 2 },
  { k: "hrv", n: ["Heart rate variability", "Variabilitatea pulsului"], u: "ms", dir: 1, src: "day", minSd: 4 },
  { k: "spo2", n: ["SpO₂ (night)", "SpO₂ (noaptea)"], u: "%", dir: 1, src: "day", minSd: 0.4 },
  { k: "skinT", n: ["Skin temperature", "Temperatura pielii"], u: "°C", dir: 0, src: "day", minSd: 0.2 },
  { k: "activeMin", n: ["Active minutes", "Minute active"], u: "min", dir: 1, src: "day", minSd: 8 },
];
export function twinDrift(S) {
  return TWIN_MEASURES.map((m) => {
    const rows = (m.src === "twin" ? S.twin : S.sensorDays) || [];
    const series = rows.map((x) => ({ v: x[m.k], day: x.day, pre: !!x.pre })).filter((x) => typeof x.v === "number");
    return { ...m, series, ...drift(series, { dir: m.dir, n: m.src === "twin" ? 1 : 3, minSd: m.minSd }) };
  });
}
function twinHTML(S) {
  const rows = twinDrift(S);
  return `<table class="nf-table"><thead><tr><th>${L("Measure", "Măsură")}</th><th>${L("Baseline", "Bază")}</th><th>${L("Latest", "Ultima")}</th><th>${L("Trend", "Tendință")}</th><th></th></tr></thead><tbody>
    ${rows.map((d) => { const last = d.series.slice(-1)[0];
      return `<tr><td>${L(...d.n)}<small class="muted"> · ${d.src === "twin" ? L("scan", "scanare") : L("daily", "zilnic")}</small></td><td class="mono">${d.ready ? r1(d.base.mean) : "–"} ${d.u}</td><td class="mono">${last ? last.v : "–"} ${d.u}</td>
        <td>${sparkSVG(d.series.slice(-20), d.base, d.dir)}</td><td><span class="nf-tag ${["ok", "warn", "bad"][d.level || 0]}">${d.ready ? ST()[d.level] : "–"}</span></td></tr>`; }).join("")}</tbody></table>
    <p class="muted small">${L("Trend and flag, not diagnosis. A flag means “worth a look with the crew medical officer”, nothing more.", "Tendință și semnal, nu diagnostic. Un semnal înseamnă „merită discutat cu ofițerul medical”, nimic mai mult.")}</p>`;
}
// what the console gets: the summaries only
export function twinSummary(S) {
  return twinDrift(S).map((d) => ({ k: d.k, level: d.level || 0, base: d.ready ? r1(d.base.mean) : null, last: d.series.length ? d.series[d.series.length - 1].v : null }));
}
