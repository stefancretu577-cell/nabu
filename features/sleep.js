/* Sleep, light and workload. Numbers only:
   S.sleepLog  [{ day, bed, wake, dur, q, nap }]   bed/wake as minutes after midnight, dur in hours, q quality 1–5, nap minutes
   S.workload  [{ day, hours, tlx }]               hours worked, NASA-TLX mean 0–100 (the six item ratings are not stored)
   The light schedule follows the ISS Solid State Lighting Assembly modes: blue-enriched light after waking ("phase
   shift"), general light by day, and warm, blue-depleted light before sleep ("pre-sleep"), then dark. */
import { L } from "./i18n.js";
import { mean, sd } from "./baseline.js";

const A = () => window.NABU_APP;
const hm = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const toMin = (s) => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0); };
const r1 = (x) => Math.round(x * 10) / 10;

export function sleepStats(S, day = S.day) {
  const log = (S.sleepLog || []).filter((x) => x.day > day - 7 && x.day <= day);
  if (!log.length) return null;
  // mid-sleep in minutes from 18:00, so a night that crosses midnight stays one number
  const mids = log.map((x) => { let b = x.bed < 18 * 60 ? x.bed + 1440 : x.bed; let w = x.wake + 1440; if (w <= b) w += 1440; return ((b + w) / 2) - 18 * 60; });
  const durs = log.map((x) => x.dur);
  return { nights: log.length, avgDur: r1(mean(durs)), debt: r1(log.reduce((s, x) => s + Math.max(0, 8 - x.dur), 0)), regularity: Math.round(sd(mids)), mid: mean(mids) + 18 * 60, quality: r1(mean(log.map((x) => x.q))) };
}
export function workloadStats(S, day = S.day) {
  const w = (S.workload || []).filter((x) => x.day > day - 7 && x.day <= day);
  return w.length ? { days: w.length, hours: r1(mean(w.map((x) => x.hours))), tlx: Math.round(mean(w.map((x) => x.tlx))) } : null;
}
// the four light modes across 24 h, from the usual wake and bed times
export function lightPlan(wake, bed) {
  return [
    { from: wake, to: wake + 120, mode: "shift", name: [L("Blue-enriched (wake-up)")], k: 6500 },
    { from: wake + 120, to: bed - 120, mode: "day", name: [L("General (day)")], k: 4500 },
    { from: bed - 120, to: bed, mode: "pre", name: [L("Pre-sleep (warm, low blue)")], k: 2700 },
    { from: bed, to: wake + 1440, mode: "dark", name: [L("Dark (sleep)")], k: 0 },
  ];
}
export function usualTimes(S) {
  const log = (S.sleepLog || []).slice(-7);
  if (!log.length) return { wake: 7 * 60, bed: 23 * 60 };
  const bed = mean(log.map((x) => (x.bed < 12 * 60 ? x.bed + 1440 : x.bed))) % 1440, wake = mean(log.map((x) => x.wake));
  return { wake, bed: bed < wake ? bed + 1440 : bed };
}
export function modeAt(S, minute) {
  const { wake, bed } = usualTimes(S);
  let m = minute; if (m < wake) m += 1440;
  return lightPlan(wake, bed).find((p) => m >= p.from && m < p.to)?.mode || "day";
}
// advice that takes sleep and workload together, in order of importance
export function advice(S) {
  const s = sleepStats(S), w = workloadStats(S), out = [];
  if (!s) return [L("Log a few nights to get advice that fits your own sleep.")];
  if (w && w.tlx >= 65 && s.avgDur < 6.5) out.push(L("High workload and short sleep together: ask the commander to move one non-critical task, and protect a full sleep period tonight."));
  if (s.debt >= 5) out.push(L(`About ${s.debt} h of sleep debt this week. A 20-minute nap before 15:00 helps without hurting the night.`));
  if (s.regularity > 60) out.push(L(`Your sleep timing moves by about ${s.regularity} min from night to night. Keeping the same wake time (±30 min) steadies the body clock most.`));
  if (w && w.hours >= 11) out.push(L(`You average ${w.hours} h of work a day. Block one real break in the schedule, away from screens.`));
  if (s.quality <= 2.5) out.push(L("Sleep quality is low. Cooler crew quarters, earplugs and the pre-sleep light 2 h before bed are the first things to try."));
  if (!out.length) out.push(L("Sleep and workload look balanced this week. Keep the same rhythm."));
  return out;
}

/* ───────── habitat lighting (tints the game view) ───────── */
const LKEY = "nabu.lightMode";
export function applyLight() {
  const app = A(); if (!app) return;
  let mode = localStorage.getItem(LKEY) || "off";
  if (mode === "auto") { const d = new Date(); mode = modeAt(app.S, d.getHours() * 60 + d.getMinutes()); }
  document.body.dataset.light = mode === "off" ? "" : mode;
}
setInterval(applyLight, 60000);

export function openSleep(push) { const app = A(); (push ? app.sub : app.openPanel)(L("Sleep, light & workload"), render, { wide: true }); }
function timeline(S) {
  const { wake, bed } = usualTimes(S), plan = lightPlan(wake, bed), W = 600;
  const x = (m) => (((m - wake + 1440) % 1440) / 1440) * W;
  return `<svg class="nf-day" viewBox="0 0 ${W} 46" role="img" aria-label="${L("Light schedule over 24 hours")}">
    ${plan.map((p) => `<rect x="${x(p.from)}" y="6" width="${Math.max(2, ((p.to - p.from) / 1440) * W)}" height="20" class="lm-${p.mode}"><title>${hm(p.from)}–${hm(p.to)} · ${p.name[0]}</title></rect>`).join("")}
    ${plan.map((p) => `<text x="${x(p.from) + 3}" y="40">${hm(p.from)}</text>`).join("")}</svg>
    <div class="nf-legend">${plan.map((p) => `<span><i class="lm-${p.mode}"></i>${p.name[0]}</span>`).join("")}</div>`;
}
function render(b) {
  const app = A(), S = app.S, s = sleepStats(S), w = workloadStats(S), last = (S.sleepLog || []).slice(-1)[0], mode = localStorage.getItem(LKEY) || "off";
  const TLX = [["mental", L("Mental demand")], ["physical", L("Physical demand")], ["temporal", L("Time pressure")], ["performance", L("How unsuccessful you felt")], ["effort", L("Effort")], ["frustration", L("Frustration")]];
  b.innerHTML = `
    <div class="card"><h3>${L("Last night")}</h3>
      <div class="nf-form">
        <label>${L("Went to bed")} <input type="time" id="sl-bed" value="${hm(last?.bed ?? 23 * 60)}"></label>
        <label>${L("Woke up")} <input type="time" id="sl-wake" value="${hm(last?.wake ?? 7 * 60)}"></label>
        <label>${L("Quality")} <select id="sl-q">${[1, 2, 3, 4, 5].map((q) => `<option value="${q}" ${q === (last?.q ?? 3) ? "selected" : ""}>${q} · ${[L("very poor"), L("poor"), L("ok"), L("good"), L("very good")][q - 1]}</option>`).join("")}</select></label>
        <label>${L("Naps (min)")} <input type="number" id="sl-nap" min="0" max="240" step="5" value="0"></label>
      </div><button class="primary" id="sl-save">${L("Save the night")}</button>${(S.daily.got.sleepLog) ? ` <span class="muted small">${L("saved today")}</span>` : ""}</div>
    <div class="card"><h3>${L("This week")}</h3>
      ${s ? `<div class="nf-kpis"><div><b>${s.avgDur} h</b><span>${L("average sleep")}</span></div><div><b>${s.debt} h</b><span>${L("sleep debt (vs 8 h)")}</span></div>
        <div><b>±${s.regularity} min</b><span>${L("timing regularity")}</span></div><div><b>${hm(s.mid)}</b><span>${L("mid-sleep")}</span></div>
        ${w ? `<div><b>${w.tlx}</b><span>${L("workload (TLX 0–100)")}</span></div><div><b>${w.hours} h</b><span>${L("work per day")}</span></div>` : ""}</div>` : `<p class="muted">${L("No nights logged yet.")}</p>`}
      <h3>${L("Advice")}</h3><ul class="nf-adv">${advice(S).map((a) => `<li>${a}</li>`).join("")}</ul></div>
    <div class="card"><h3>${L("Light schedule")}</h3><p class="muted small">${L("Built from your usual wake and bed times, after the ISS LED lighting modes.")}</p>${timeline(S)}
      <div class="nf-seg" role="group" aria-label="${L("Habitat lighting")}">${[["off", L("Off")], ["auto", L("Follow the schedule")], ["shift", L("Wake-up")], ["pre", L("Pre-sleep")]].map(([k, n]) => `<button class="${mode === k ? "on" : ""}" data-lm="${k}" aria-pressed="${mode === k}">${n}</button>`).join("")}</div>
      <p class="muted small">${L("“Follow the schedule” tints the base lighting by your real clock.")}</p></div>
    <div class="card"><h3>${L("Today's workload")}</h3><p class="muted small">${L("NASA-TLX, 0 = very low, 100 = very high. Only the average is kept.")}</p>
      <div class="nf-form">${TLX.map(([k, n]) => `<label class="slider-row">${n}<input type="range" min="0" max="100" step="5" value="50" data-tlx="${k}"><span class="mono" data-v="${k}">50</span></label>`).join("")}
      <label>${L("Hours worked")} <input type="number" id="wl-h" min="0" max="18" step="0.5" value="9"></label></div>
      <button class="primary" id="wl-save">${L("Save workload")}</button></div>`;
  b.querySelectorAll("[data-tlx]").forEach((i) => (i.oninput = () => (b.querySelector(`[data-v=${i.dataset.tlx}]`).textContent = i.value)));
  b.querySelector("#sl-save").onclick = () => {
    const bed = toMin(b.querySelector("#sl-bed").value), wake = toMin(b.querySelector("#sl-wake").value);
    let dur = (wake - bed + 1440) % 1440 / 60; if (dur === 0) dur = 24;
    const e = { day: S.day, bed, wake, dur: r1(dur), q: +b.querySelector("#sl-q").value, nap: Math.max(0, Math.min(240, +b.querySelector("#sl-nap").value || 0)) };
    S.sleepLog = (S.sleepLog || []).filter((x) => x.day !== S.day); S.sleepLog.push(e); S.sleepLog = S.sleepLog.slice(-200);
    app.logAct("sleep", `Sleep log · ${e.dur} h, quality ${e.q}/5`, e.dur < 6 ? "warn" : "ok");
    if (!S.daily.got.sleepLog) { S.daily.got.sleepLog = true; app.addCoins(8, L("Sleep log")); }
    app.save(); applyLight(); render(b);
  };
  b.querySelector("#wl-save").onclick = () => {
    const vals = [...b.querySelectorAll("[data-tlx]")].map((i) => +i.value);
    const e = { day: S.day, hours: Math.max(0, Math.min(18, +b.querySelector("#wl-h").value || 0)), tlx: Math.round(mean(vals)) };
    S.workload = (S.workload || []).filter((x) => x.day !== S.day); S.workload.push(e); S.workload = S.workload.slice(-200);
    app.logAct("workload", `Workload · TLX ${e.tlx}, ${e.hours} h`, e.tlx >= 70 ? "warn" : "ok");
    if (!S.daily.got.workload) { S.daily.got.workload = true; app.addCoins(5, L("Workload check")); }
    app.save(); render(b);
  };
  b.querySelectorAll("[data-lm]").forEach((x) => (x.onclick = () => { localStorage.setItem(LKEY, x.dataset.lm); applyLight(); render(b); }));
}
