/* Nabu features: loaded by app.js through window.NABU_APP (see the bridge in app.js).
   Adds the Lab (a hub for the new modules), keeps the console summaries up to date, registers the sensors and the
   offline service worker, and starts pitch mode on ?pitch. */
import { L, lang, setLang } from "./i18n.js";
import { openCognition, cogDrift } from "./cognition.js";
import { openSleep, applyLight } from "./sleep.js";
import { openCrew, crewSummary } from "./crew.js";
import * as sensors from "./sensors.js";
import { quantumSensor } from "./quantum.js";
import { openBodyMap, ensureData, twinSummary } from "./bodymap.js";
import { openCountermeasures, triggers } from "./countermeasures.js";
import { startPitch } from "./pitch.js";

const app = window.NABU_APP;
const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "features/features.css"; document.head.append(css);

sensors.register(sensors.smartGarment(() => app.S));
sensors.register(sensors.bodyScanner(() => app.S));
sensors.register(quantumSensor(() => app.S));

// numbers the console reads (crew aggregate, twin flags, cognition drift levels), refreshed when the day or data changes
function summaries() {
  const S = app.S; ensureData(S);
  S.crew = crewSummary(S);
  S.twinSum = twinSummary(S);
  S.cogSum = cogDrift(S).map((d) => ({ id: d.id, level: d.level, ready: !!d.ready, base: d.ready ? Math.round(d.base.mean * 10) / 10 : null, now: d.ready ? Math.round(d.ewma * 10) / 10 : null, z: d.ready ? Math.round(d.adverse * 100) / 100 : null }));
  app.save();
}
// once a day, if something drifted, offer self-care (never more than once a day)
function nudge() {
  const S = app.S, t = triggers(S);
  if (!t.length || S.daily.got.cmNudge) return;
  S.daily.got.cmNudge = true; app.save();
  const el = document.createElement("div"); el.className = "dm nf-nudge";
  el.innerHTML = `<div class="dm-h"><span class="nf-ic">✦</span><span><b>${L("A small suggestion", "O mică sugestie")}</b><small>${t[0].text}</small></span></div>
    <p>${L("There are a few self-guided options that might help today. They work without Earth.", "Există câteva opțiuni ghidate care te-ar putea ajuta azi. Funcționează fără Pământ.")}</p>
    <div class="dm-a"><button class="primary" data-a="open">${L("Show options", "Arată opțiunile")}</button><button class="secondary" data-a="later">${L("Not now", "Nu acum")}</button></div>`;
  document.body.append(el);
  el.onclick = (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; el.remove(); if (a === "open") openCountermeasures(false, t[0].why); };
}

const MODS = () => [
  ["cog", "🧠", L("Cognition", "Cogniție"), L("8 short daily tasks · drift against your baseline", "8 sarcini zilnice scurte · deriva față de baza ta"), () => openCognition(true)],
  ["sleep", "🌙", L("Sleep, light & workload", "Somn, lumină și muncă"), L("Sleep log, circadian light plan, workload-aware advice", "Jurnal de somn, plan de lumină, sfaturi după volumul de muncă"), () => openSleep(true)],
  ["crew", "👥", L("Crew check-in", "Starea echipajului"), L("Anonymous cohesion trend and conflict early warning", "Tendința anonimă a coeziunii și avertizare de conflict"), () => openCrew(true)],
  ["body", "🫀", L("Body map & digital twin", "Harta corpului și geamănul digital"), L("Smart-garment feed, 3D scans, trends", "Date de la tricoul inteligent, scanări 3D, tendințe"), () => openBodyMap(true)],
  ["cm", "✦", L("Self-care options", "Opțiuni de autoîngrijire"), L("Breathing, light, problem-solving, thought record, exercise", "Respirație, lumină, rezolvarea problemelor, jurnalul gândurilor, exercițiu"), () => openCountermeasures(true)],
  ["research", "⚛", L("Research: crew schedule optimizer", "Cercetare: optimizarea programului"), L("Exploratory, quantum-inspired annealing · opens a page", "Explorator, recoacere inspirată cuantic · deschide o pagină"), () => window.open("research/scheduler.html", "_blank", "noopener")],
  ["pitch", "▶", L("Pitch mode · 3 minutes", "Modul prezentare · 3 minute"), L("A guided tour: astronaut, psychologist, privacy", "Tur ghidat: astronaut, psiholog, confidențialitate"), () => { app.close(); startPitch(); }],
];
export function openLab() {
  app.openPanel(L("Nabu Lab", "Laboratorul Nabu"), (b) => {
    summaries();
    const t = triggers(app.S), delay = +localStorage.getItem("nabu.delayMin") || 0, q = window.NABU_SYNC?.queue;
    b.innerHTML = `<p class="muted">${L("New tools for the 180-day mission. All health data is simulated.", "Unelte noi pentru misiunea de 180 de zile. Toate datele de sănătate sunt simulate.")}</p>
      ${t.length ? `<button class="psy-last nf-alert" id="lab-cm">✦ ${t[0].text} · ${L("self-care options", "opțiuni de autoîngrijire")} ›</button>` : ""}
      <div class="earn-grid nf-lab">${MODS().map(([id, ic, n, d]) => `<button class="earn-card" data-mod="${id}"><span class="ic nf-emoji" aria-hidden="true">${ic}</span><span class="t">${n}</span><span class="d">${d}</span></button>`).join("")}</div>
      <div class="card"><h3>${L("Settings", "Setări")}</h3>
        <div class="nf-row"><span>${L("Language", "Limba")}</span><div class="nf-seg">${[["en", "English"], ["ro", "Română"]].map(([k, n]) => `<button data-lang="${k}" class="${lang() === k ? "on" : ""}" aria-pressed="${lang() === k}">${n}</button>`).join("")}</div></div>
        <div class="nf-row"><span>${L("Earth link delay (demo)", "Întârzierea legăturii cu Pământul (demo)")}</span><div class="nf-seg">${[0, 5, 10, 20].map((m) => `<button data-delay="${m}" class="${delay === m ? "on" : ""}" aria-pressed="${delay === m}">${m ? m + " min" : L("off", "oprit")}</button>`).join("")}</div></div>
        <p class="muted small">${L("With a delay, every update to the psychologist waits in a queue on this device, like a message to Mars, and is sent when it is due or when the link is back.", "Cu întârziere, fiecare actualizare către psiholog așteaptă într-o coadă pe acest dispozitiv, ca un mesaj spre Marte, și pleacă la timp sau când revine legătura.")}
          ${q && q.waiting ? ` <b>${L(`${q.waiting} update(s) waiting · next in ${Math.ceil(q.nextInMs / 60000)} min`, `${q.waiting} actualizare(i) în așteptare · următoarea în ${Math.ceil(q.nextInMs / 60000)} min`)}</b>` : ""}</p>
        <div class="nf-row"><span>${L("Offline", "Offline")}</span><span class="small" id="lab-off">${navigator.serviceWorker?.controller ? L("ready: the app works without a connection", "pregătit: aplicația merge fără conexiune") : L("preparing…", "se pregătește…")}</span></div></div>`;
    b.querySelectorAll("[data-mod]").forEach((x) => (x.onclick = () => MODS().find((m) => m[0] === x.dataset.mod)[4]()));
    b.querySelector("#lab-cm")?.addEventListener("click", () => openCountermeasures(true, t[0].why));
    b.querySelectorAll("[data-lang]").forEach((x) => (x.onclick = () => { setLang(x.dataset.lang); openLab(); }));
    b.querySelectorAll("[data-delay]").forEach((x) => (x.onclick = () => { window.NABU_SYNC?.setDelay(+x.dataset.delay); localStorage.setItem("nabu.delayMin", x.dataset.delay); openLab(); }));
  }, { wide: true });
}

// the Lab button in the top bar, next to the coins
const hud = document.getElementById("hud-coins");
if (hud && !document.getElementById("hud-lab")) {
  const btn = document.createElement("button"); btn.id = "hud-lab"; btn.className = "hud-lab";
  btn.title = L("Nabu Lab: cognition, sleep, crew, body map, self-care", "Laboratorul Nabu: cogniție, somn, echipaj, corp, autoîngrijire");
  btn.innerHTML = `<span aria-hidden="true">✦</span> ${L("Lab", "Lab")}`; btn.onclick = openLab; hud.before(btn);
  window.addEventListener("nabu:lang", () => { btn.innerHTML = `<span aria-hidden="true">✦</span> ${L("Lab", "Lab")}`; });
}

window.NABU_FEATURES = { openLab, openCognition, openSleep, openCrew, openBodyMap, openCountermeasures, startPitch, applyLight, sensors, summaries };
summaries(); applyLight();
window.addEventListener("nabu:day", () => { summaries(); setTimeout(nudge, 2500); });
setTimeout(nudge, 8000);
setInterval(summaries, 60000);

// offline-first: cache the app (not on the test runner, not on file://)
if ("serviceWorker" in navigator && location.protocol !== "file:" && !location.pathname.includes("/tools/")) navigator.serviceWorker.register("sw.js").catch(() => {});

if (new URLSearchParams(location.search).has("pitch")) setTimeout(startPitch, 1500);
