/* Pitch mode: a 3-minute guided tour for a demo or a NASA pitch. Opens the real screens one after another:
   the astronaut side, the psychologist side and the privacy guarantee, with a short caption and a timer.
   Start it from the Lab, or open index.html?pitch (add &test for a full base). Arrow keys move, Esc ends. */
import { L } from "./i18n.js";

const A = () => window.NABU_APP;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STEPS = () => [
  { s: 15, t: L("The problem", "Problema"), p: L("On a Mars mission the crew is up to 40 minutes from any reply. Mood, sleep and teamwork drift slowly, and nobody on Earth can see it in time.", "Într-o misiune spre Marte, echipajul e la până la 40 de minute de orice răspuns. Dispoziția, somnul și lucrul în echipă alunecă încet, iar pe Pământ nimeni nu vede la timp."), go: (a) => { a.close(); a.go("base"); } },
  { s: 20, t: L("A cozy base, and daily check-ins that feel like games", "O bază primitoare și verificări zilnice care par jocuri"), p: L("Eight 1-minute tasks cover the domains of NASA's Cognition battery. Each result is compared only with the astronaut's own baseline; drift is a smoothed trend, not one bad day.", "Opt sarcini de un minut acoperă domeniile bateriei Cognition a NASA. Fiecare rezultat se compară doar cu baza astronautului; deriva e o tendință netezită, nu o zi proastă."), go: () => window.NABU_FEATURES.openCognition(false) },
  { s: 20, t: L("Sleep, light and workload together", "Somn, lumină și volum de muncă împreună"), p: L("A sleep log and NASA-TLX workload feed advice and a circadian light plan modelled on the ISS LED modes. The base lighting can follow it.", "Jurnalul de somn și volumul de muncă NASA-TLX dau sfaturi și un plan de lumină după modurile LED de pe ISS. Lumina bazei îl poate urma."), go: () => window.NABU_FEATURES.openSleep(false) },
  { s: 20, t: L("Body map and digital twin", "Harta corpului și geamănul digital"), p: L("A smart-garment feed (simulated, Astroskin-style) colours the body map; 3D scans every 14 days and daily summaries become trends against the pre-flight baseline. Trend and flag, not diagnosis.", "Datele unui tricou inteligent (simulate, tip Astroskin) colorează harta corpului; scanările 3D la 14 zile și rezumatele zilnice devin tendințe față de baza dinainte de zbor. Tendință și semnal, nu diagnostic."), go: () => window.NABU_FEATURES.openBodyMap(false) },
  { s: 20, t: L("When something drifts, help that works without Earth", "Când ceva alunecă, ajutor care merge fără Pământ"), p: L("Breathing, light exposure, structured problem-solving, a CBT thought record and an exercise plan. Nothing typed is stored or sent.", "Respirație, expunere la lumină, rezolvarea structurată a problemelor, jurnalul gândurilor și un plan de exerciții. Nimic din ce se scrie nu se păstrează și nu se trimite."), go: () => window.NABU_FEATURES.openCountermeasures(false) },
  { s: 20, t: L("The crew, anonymously", "Echipajul, anonim"), p: L("A 20-second check-in gives a crew-level cohesion trend, shown only for days with at least 3 answers, and an early warning when cohesion falls or tension rises.", "O verificare de 20 de secunde dă tendința coeziunii echipajului, afișată doar în zilele cu cel puțin 3 răspunsuri, și o avertizare când coeziunea scade sau tensiunea crește."), go: () => window.NABU_FEATURES.openCrew(false) },
  { s: 30, t: L("The psychologist on Earth sees numbers, not words", "Psihologul de pe Pământ vede cifre, nu cuvinte"), p: L("Trends, drift alerts and flags arrive through an end-to-end encrypted link. Never journal text, answers or camera images.", "Tendințele, alertele de derivă și semnalele sosesc printr-o legătură criptată cap-coadă. Niciodată textul jurnalului, răspunsurile sau imagini de la cameră."), frame: "doctor.html", go: (a) => a.close() },
  { s: 25, t: L("The privacy guarantee, shown", "Garanția de confidențialitate, arătată"), p: L("This is exactly what leaves the tablet, after the whitelist filter and before encryption. A test fails the build if journal text, an answer or an image ever appears in it.", "Exact asta pleacă de pe tabletă, după filtrul de tip listă albă și înainte de criptare. Un test oprește versiunea dacă textul jurnalului, un răspuns sau o imagine apar vreodată aici."), payload: true, go: (a) => a.close() },
  { s: 10, t: L("A prototype, not a medical device", "Un prototip, nu un dispozitiv medical"), p: L("All health data is simulated. Next: validation against the NASA Cognition battery in an analog habitat. Thank you.", "Toate datele de sănătate sunt simulate. Urmează: validarea față de bateria Cognition a NASA într-un habitat analog. Mulțumim."), go: (a) => { a.close(); a.go("planet"); } },
];

let state = null;
export function startPitch() {
  stopPitch();
  const el = document.createElement("div"); el.className = "nf-pitch"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", L("Pitch mode", "Modul prezentare"));
  document.body.append(el); document.body.classList.add("nf-pitching");
  state = { el, i: 0, timer: null, left: 0 };
  const key = (e) => { if (!state) return; if (e.key === "Escape") stopPitch(); if (e.key === "ArrowRight") show(state.i + 1); if (e.key === "ArrowLeft") show(state.i - 1); };
  addEventListener("keydown", key); state.key = key;
  show(0);
}
export function stopPitch() {
  if (!state) return; clearInterval(state.timer); removeEventListener("keydown", state.key); state.el.remove(); document.body.classList.remove("nf-pitching"); state = null;
}
function payloadHTML() {
  const S = A().S, F = window.NABU_SYNC_FILTER;
  if (!F) return "";
  const out = { "nabu.en.v2": F.state(S) };
  const txt = JSON.stringify(out, null, 1).slice(0, 1600);
  return `<pre class="nf-payload">${esc(txt)}${txt.length >= 1600 ? "\n…" : ""}</pre>
    <div class="nf-row small"><span>✓ ${L("journal text", "textul jurnalului")}: <b>${L("not in the payload", "nu e în date")}</b></span><span>✓ ${L("answers", "răspunsuri")}: <b>${L("not in the payload", "nu sunt în date")}</b></span><span>✓ ${L("images", "imagini")}: <b>${L("not in the payload", "nu sunt în date")}</b></span><span>🔒 AES-GCM · ${L("key only in the link", "cheia doar în link")}</span></div>`;
}
function show(i) {
  const steps = STEPS(); if (!state) return; if (i < 0) i = 0; if (i >= steps.length) return stopPitch();
  state.i = i; const st = steps[i], a = A();
  try { st.go && st.go(a); } catch (e) { console.warn(e); }
  state.left = st.s; clearInterval(state.timer);
  const total = steps.reduce((s, x) => s + x.s, 0), before = steps.slice(0, i).reduce((s, x) => s + x.s, 0);
  state.el.innerHTML = `<div class="nf-pitch-card ${st.frame || st.payload ? "big" : ""}">
    <div class="nf-pitch-top"><span class="nf-tag info">${i + 1} / ${steps.length}</span><b>${st.t}</b><button class="ghost" data-p="x" aria-label="${L("End pitch mode", "Închide modul prezentare")}">✕</button></div>
    <p>${st.p}</p>
    ${st.frame ? `<iframe class="nf-pitch-frame" src="${st.frame}" title="${L("Psychologist console", "Consola psihologului")}"></iframe>` : ""}
    ${st.payload ? payloadHTML() : ""}
    <div class="nf-pitch-bar"><i style="width:${(before / total) * 100}%"></i></div>
    <div class="nf-pitch-nav"><button class="secondary" data-p="prev" ${i ? "" : "disabled"}>‹ ${L("Back", "Înapoi")}</button><span class="mono" id="nf-left">${st.s}s</span><button class="primary" data-p="next">${i === steps.length - 1 ? L("Finish", "Gata") : L("Next", "Înainte")} ›</button></div></div>`;
  state.el.querySelector("[data-p=x]").onclick = stopPitch;
  state.el.querySelector("[data-p=prev]").onclick = () => show(state.i - 1);
  state.el.querySelector("[data-p=next]").onclick = () => show(state.i + 1);
  state.timer = setInterval(() => { if (!state) return; state.left--; const n = state.el.querySelector("#nf-left"); if (n) n.textContent = state.left + "s"; if (state.left <= 0) show(state.i + 1); }, 1000);
}
