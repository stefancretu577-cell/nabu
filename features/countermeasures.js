/* Autonomous countermeasures: when a drift or flag shows up, the astronaut gets self-guided options that work with no
   contact with Earth (Mars round-trip delays reach about 40 minutes).
   Options: paced breathing, light exposure, structured problem-solving (PST), a CBT-style thought record, an exercise plan.
   Privacy: whatever the astronaut writes in PST or the thought record is not stored by default. If they choose to keep
   it, it stays in localStorage "nabu.cm.private" on this device only. The synced state gets only S.cm:
   [{ day, kind, why, before?, after? }] (which option was used, why it was offered, and 0–100 ratings). */
import { L } from "./i18n.js";
import { cogDrift } from "./cognition.js";
import { sleepStats } from "./sleep.js";
import { crewFlag } from "./crew.js";
import { twinDrift } from "./bodymap.js";
import { EXERCISES } from "../exercise.js";

const A = () => window.NABU_APP;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PKEY = "nabu.cm.private";

// everything that currently suggests a countermeasure, most important first
export function triggers(S) {
  const out = [];
  for (const d of cogDrift(S)) if (d.level >= 2) out.push({ why: "cognition", lv: 2, text: L(`${L(...d.name)} drifting from your baseline`, `${L(...d.name)} în derivă față de baza ta`) });
  const s = sleepStats(S); if (s && (s.debt >= 6 || s.avgDur < 6)) out.push({ why: "sleep", lv: 2, text: L(`Short sleep this week (${s.avgDur} h on average)`, `Somn scurt săptămâna asta (${s.avgDur} h în medie)`) });
  const c = crewFlag(S); if (c.level >= 1) out.push({ why: "crew", lv: c.level, text: L("Signs of team strain in the crew trend", "Semne de tensiune în tendința echipajului") });
  for (const d of twinDrift(S)) if (d.level >= 2 && d.src === "day") out.push({ why: "body", lv: 1, text: L(`${L(...d.n)} away from your usual range`, `${L(...d.n)} în afara intervalului obișnuit`) });
  const m = (S.mood || []).slice(-1)[0]; if (m && m.stress >= 8) out.push({ why: "stress", lv: 1, text: L("High stress at your last mood check-in", "Stres mare la ultima verificare a stării") });
  return out;
}
// which options fit which reason (best first)
const FIT = { cognition: ["light", "breath", "exercise", "pst"], sleep: ["light", "breath", "pst", "exercise"], crew: ["pst", "cbt", "breath"], stress: ["breath", "cbt", "pst", "exercise"], body: ["exercise", "breath"], any: ["breath", "light", "pst", "cbt", "exercise"] };
const OPT = () => ({
  breath: [L("Paced breathing", "Respirație ritmată"), L("2–5 minutes, slow breathing at about 6 breaths a minute.", "2–5 minute, respirație lentă, aproximativ 6 respirații pe minut.")],
  light: [L("Light exposure", "Expunere la lumină"), L("20–30 minutes of blue-enriched light, best within 2 h of waking.", "20–30 de minute de lumină îmbogățită în albastru, ideal în primele 2 h după trezire.")],
  pst: [L("Structured problem-solving", "Rezolvarea structurată a problemelor"), L("Five steps from a vague worry to one concrete next action.", "Cinci pași de la o grijă vagă la o acțiune concretă.")],
  cbt: [L("Thought record", "Jurnalul gândurilor"), L("A CBT-style check of one upsetting thought: evidence, then a balanced view.", "O verificare în stil CBT a unui gând supărător: dovezi, apoi o perspectivă echilibrată.")],
  exercise: [L("Exercise plan", "Plan de exerciții"), L("A short plan with the camera workout, fitted to today.", "Un plan scurt cu antrenamentul cu cameră, potrivit pentru azi.")],
});
function log(kind, why, extra = {}) {
  const app = A(), S = app.S; (S.cm ||= []).push({ day: S.day, kind, why, ...extra }); S.cm = S.cm.slice(-300);
  app.logAct("selfcare", `Self-care · ${OPT()[kind][0]}`, "ok");
  if (!S.daily.got["cm_" + kind]) { S.daily.got["cm_" + kind] = true; app.addCoins(5, L("Self-care", "Autoîngrijire")); }
  app.save();
}

export function openCountermeasures(push, why) {
  const app = A(); (push ? app.sub : app.openPanel)(L("Self-care options", "Opțiuni de autoîngrijire"), (b) => render(b, why), { wide: true });
}
function render(b, why) {
  const app = A(), S = app.S, tr = triggers(S), reason = why || tr[0]?.why || "any", opts = FIT[reason] || FIT.any, O = OPT();
  b.innerHTML = `<p class="muted">${L("These work without Earth. Pick whatever feels doable; none of them is a test.", "Funcționează fără Pământ. Alege ce ți se pare realizabil; niciuna nu e un test.")}</p>
    ${tr.length ? `<div class="card"><h3>${L("Why now", "De ce acum")}</h3><ul class="nf-adv">${tr.slice(0, 4).map((t) => `<li>${esc(t.text)}</li>`).join("")}</ul></div>` : ""}
    <div class="earn-grid">${[...opts, ...Object.keys(O).filter((k) => !opts.includes(k))].map((k, i) => `<button class="earn-card ${i === 0 ? "hot" : ""}" data-cm="${k}"><span class="t">${O[k][0]}</span><span class="d">${O[k][1]}</span><span class="r">${i === 0 ? L("suggested", "sugerat") : ""}</span></button>`).join("")}</div>
    <p class="muted small">${L("If you feel unsafe or the feeling does not ease, call the crew medical officer or ask Dr. Matei for a call. These options are support, not treatment.", "Dacă nu te simți în siguranță sau starea nu trece, cheamă ofițerul medical sau cere un apel cu Dr. Matei. Aceste opțiuni sunt sprijin, nu tratament.")}</p>`;
  b.querySelectorAll("[data-cm]").forEach((x) => (x.onclick = () => run(x.dataset.cm, reason)));
}
function run(kind, why) {
  const app = A();
  if (kind === "breath") { log("breath", why); return app.openBreath(true); }
  if (kind === "exercise") return app.sub(OPT().exercise[0], (b) => exercisePlan(b, why));
  if (kind === "light") return app.sub(OPT().light[0], (b) => lightSession(b, why));
  if (kind === "pst") return app.sub(OPT().pst[0], (b) => steps(b, why, "pst"));
  if (kind === "cbt") return app.sub(OPT().cbt[0], (b) => steps(b, why, "cbt"));
}
function lightSession(b, why) {
  const app = A(); let left = 20 * 60, timer = null;
  b.innerHTML = `<div class="card nf-lightcard"><h3>${L("Blue-enriched light", "Lumină îmbogățită în albastru")}</h3>
    <p>${L("Sit near the crew-quarters light set to “wake-up”, at eye level, for about 20 minutes. Read or have breakfast; no need to look straight at it. Later than 2 h before bed it can delay your sleep, so then choose breathing instead.", "Stai lângă lumina din cabină setată pe „trezire”, la nivelul ochilor, aproximativ 20 de minute. Poți citi sau lua micul dejun; nu e nevoie să privești direct. Cu mai puțin de 2 h înainte de culcare îți poate întârzia somnul, așa că atunci alege respirația.")}</p>
    <div class="nf-big mono" id="ls-t">20:00</div><button class="primary" id="ls-go">${L("Start · set the light", "Începe · setează lumina")}</button></div>`;
  b.querySelector("#ls-go").onclick = (e) => {
    e.target.disabled = true; localStorage.setItem("nabu.lightMode", "shift"); window.NABU_FEATURES?.applyLight?.(); log("light", why);
    timer = setInterval(() => { left--; b.querySelector("#ls-t").textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`; if (left <= 0) { clearInterval(timer); localStorage.setItem("nabu.lightMode", "auto"); window.NABU_FEATURES?.applyLight?.(); app.toast(L("Light session done.", "Sesiunea de lumină s-a încheiat.")); } }, 1000);
  };
  app.setCleanup(() => clearInterval(timer));
}
const STEPS = {
  pst: () => [[L("What is the problem, in one sentence?", "Care este problema, într-o propoziție?"), L("Be specific: what happens, when, with whom.", "Fii specific: ce se întâmplă, când, cu cine.")],
    [L("What would “a bit better” look like?", "Cum ar arăta „puțin mai bine”?"), L("A small, realistic goal.", "Un obiectiv mic, realist.")],
    [L("List three possible actions, even imperfect ones.", "Scrie trei acțiuni posibile, chiar imperfecte."), ""],
    [L("For the best one: what could go well, what could go wrong?", "Pentru cea mai bună: ce ar putea merge bine, ce ar putea merge rău?"), ""],
    [L("The first step: what exactly, and when?", "Primul pas: ce anume și când?"), L("Something you can do in the next 24 h.", "Ceva ce poți face în următoarele 24 h.")]],
  cbt: () => [[L("What happened? (the situation)", "Ce s-a întâmplat? (situația)"), ""],
    [L("What went through your mind?", "Ce ți-a trecut prin minte?"), L("The thought that upset you most.", "Gândul care te-a supărat cel mai tare.")],
    [L("Evidence that the thought is true", "Dovezi că gândul este adevărat"), ""],
    [L("Evidence that it is not completely true", "Dovezi că nu este complet adevărat"), ""],
    [L("A more balanced way to see it", "Un mod mai echilibrat de a vedea lucrurile"), L("What would you tell a crewmate in your place?", "Ce i-ai spune unui coleg în locul tău?")]],
};
function steps(b, why, kind) {
  const list = STEPS[kind](), rate = kind === "cbt";
  b.innerHTML = `<div class="nf-note">${L("What you write here is not saved or sent, unless you tick “keep on this device”. Even then it never leaves this tablet.", "Ce scrii aici nu se salvează și nu se trimite, decât dacă bifezi „păstrează pe acest dispozitiv”. Chiar și atunci nu pleacă de pe tabletă.")}</div>
    ${rate ? `<label class="slider-row">${L("How strong is the feeling now? (0–100)", "Cât de puternică e starea acum? (0–100)")}<input type="range" id="cm-b" min="0" max="100" step="5" value="60"><span class="mono" id="cm-bv">60</span></label>` : ""}
    ${list.map(([q, h], i) => `<label class="nf-step"><b>${i + 1}. ${q}</b>${h ? `<small class="muted">${h}</small>` : ""}<textarea rows="2" data-s="${i}"></textarea></label>`).join("")}
    ${rate ? `<label class="slider-row">${L("And after writing it down? (0–100)", "Și după ce ai scris? (0–100)")}<input type="range" id="cm-a" min="0" max="100" step="5" value="60"><span class="mono" id="cm-av">60</span></label>` : ""}
    <label class="nf-switch"><input type="checkbox" id="cm-keep"> ${L("Keep on this device", "Păstrează pe acest dispozitiv")}</label>
    <button class="primary" id="cm-done">${L("Done", "Gata")}</button>`;
  ["b", "a"].forEach((k) => { const i = b.querySelector("#cm-" + k); if (i) i.oninput = () => (b.querySelector(`#cm-${k}v`).textContent = i.value); });
  b.querySelector("#cm-done").onclick = () => {
    const extra = rate ? { before: +b.querySelector("#cm-b").value, after: +b.querySelector("#cm-a").value } : {};
    if (b.querySelector("#cm-keep").checked) {
      try { const p = JSON.parse(localStorage.getItem(PKEY) || "[]"); p.push({ at: Date.now(), kind, text: [...b.querySelectorAll("[data-s]")].map((t) => t.value) }); localStorage.setItem(PKEY, JSON.stringify(p.slice(-50))); } catch {}
    }
    // the same on-device safety screen as the journal: only a category and level can come out of it
    const all = [...b.querySelectorAll("[data-s]")].map((t) => t.value).join("\n");
    if (all.trim()) try { A().guardian(all, "selfcare"); } catch {}
    b.querySelectorAll("[data-s]").forEach((t) => (t.value = ""));
    log(kind, why, extra); A().toast(L("Well done for taking the time.", "Bravo că ți-ai făcut timp.")); A().back();
  };
}
function exercisePlan(b, why) {
  const app = A(), S = app.S, s = sleepStats(S), tired = s && s.avgDur < 6.5;
  const plan = tired
    ? [[L("Easy aerobic: 15 min on the cycle at a pace where you can still talk", "Aerobic ușor: 15 min pe bicicletă, într-un ritm în care poți vorbi"), 15], [EXERCISES.press.name + " · 2 × 10", 6], [L("Stretching, 5 min", "Întinderi, 5 min"), 5]]
    : [[L("Interval aerobic: 4 × 4 min hard / 3 min easy", "Aerobic pe intervale: 4 × 4 min intens / 3 min ușor"), 28], [EXERCISES.squat.name + " · 3 × 10", 10], [EXERCISES.press.name + " · 3 × 10", 8]];
  b.innerHTML = `<div class="card"><h3>${tired ? L("Light day (short sleep)", "Zi ușoară (somn scurt)") : L("Normal day", "Zi normală")}</h3>
    <ol class="nf-adv">${plan.map(([t, m]) => `<li>${t} <span class="muted">· ${m} min</span></li>`).join("")}</ol>
    <p class="muted small">${L("Exercise is one of the best-supported countermeasures for mood, sleep and the bone and muscle loss of long missions.", "Exercițiul este una dintre cele mai bine susținute contramăsuri pentru dispoziție, somn și pierderea de os și mușchi în misiunile lungi.")}</p>
    <button class="primary" id="ex-go">${L("Open the camera workout", "Deschide antrenamentul cu cameră")}</button></div>`;
  b.querySelector("#ex-go").onclick = () => { log("exercise", why); app.openExercise(true); };
}
