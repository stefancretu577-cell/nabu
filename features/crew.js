/* Crew mood and cohesion, anonymised. Each crew member answers a 20-second check-in; the console and the trends only
   ever show crew-level numbers (mean and spread), and only for days with at least 3 answers (no single person can be
   picked out). The other three Lyra Base crew members are simulated.

   S.crewCheck [{ day, coh, sup, ten, hrs }]   cohesion 1–7, support 1–7, tension 0 none · 1 some · 2 serious, hours together

   Early warning (after analog findings: cohesion falls and conflict rises over long isolation, and crews split into
   subgroups; Concordia 2026, HI-SEAS, Mars-500):
     - cohesion trend down ≥ 0.8 points from the crew's own first week, or
     - tension reported in ≥ 40% of answers over the last 5 days, or
     - a wide spread of cohesion answers (SD ≥ 1.6) on 3 of the last 5 days: people see the team very differently. */
import { L } from "./i18n.js";
import { mean, sd } from "./baseline.js";

const A = () => window.NABU_APP;
const r1 = (x) => Math.round(x * 10) / 10;
const K_MIN = 3, CREW = 4;

// simulated crewmates: a slow decline after the first months, more tension in the third quarter, some daily noise
function simulated(day, who) {
  let s = (day * 2654435761 + who * 40503) >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const q3 = day > 90 && day < 140 ? 0.7 : 0, drift = Math.min(1.2, Math.max(0, (day - 45) / 100));
  return { day, coh: Math.max(1, Math.min(7, Math.round(5.8 - drift - q3 + (rnd() - 0.5) * 2 + (who === 2 && day > 100 ? -1 : 0)))),
    sup: Math.max(1, Math.min(7, Math.round(5.6 - drift * 0.8 + (rnd() - 0.5) * 2))), ten: rnd() < 0.08 + q3 * 0.35 + drift * 0.15 ? (rnd() < 0.2 ? 2 : 1) : 0, hrs: r1(3 + rnd() * 4) };
}
export function crewDays(S, upTo = S.day) {
  const mine = new Map((S.crewCheck || []).map((x) => [x.day, x]));
  const days = [];
  for (let d = Math.max(1, upTo - 59); d <= upTo; d++) {
    const ans = [1, 2, 3].map((w) => simulated(d, w)).filter((_, w) => (d * 7 + w) % 9 !== 0);   // someone skips now and then
    if (mine.has(d)) ans.push(mine.get(d));
    if (ans.length < K_MIN) { days.push({ day: d, n: ans.length, hidden: true }); continue; }
    const c = ans.map((a) => a.coh);
    days.push({ day: d, n: ans.length, coh: r1(mean(c)), cohSd: r1(sd(c)), sup: r1(mean(ans.map((a) => a.sup))), tension: Math.round((100 * ans.filter((a) => a.ten > 0).length) / ans.length), serious: ans.some((a) => a.ten === 2) });
  }
  return days;
}
export function crewFlag(S) {
  const days = crewDays(S).filter((d) => !d.hidden); if (days.length < 10) return { level: 0, reasons: [], days };
  const base = mean(days.slice(0, 7).map((d) => d.coh));
  let ew = base; for (const d of days.slice(7)) ew = 0.3 * d.coh + 0.7 * ew;
  const last5 = days.slice(-5), tension = mean(last5.map((d) => d.tension)), split = last5.filter((d) => d.cohSd >= 1.6).length;
  const reasons = [];
  if (base - ew >= 0.8) reasons.push(L(`Cohesion down ${r1(base - ew)} points from the crew's first week`, `Coeziunea a scăzut cu ${r1(base - ew)} puncte față de prima săptămână`));
  if (tension >= 40) reasons.push(L(`Tension reported in ${Math.round(tension)}% of answers (last 5 days)`, `Tensiune raportată în ${Math.round(tension)}% din răspunsuri (ultimele 5 zile)`));
  if (split >= 3) reasons.push(L("The crew sees the team very differently (wide spread on 3 of 5 days): possible subgroups", "Echipajul vede echipa foarte diferit (dispersie mare în 3 din 5 zile): posibile subgrupuri"));
  if (last5.some((d) => d.serious)) reasons.push(L("A serious tension was reported", "A fost raportată o tensiune serioasă"));
  return { level: reasons.length >= 2 || last5.some((d) => d.serious) ? 2 : reasons.length ? 1 : 0, reasons, base: r1(base), now: r1(ew), days };
}
// only what the console needs, already aggregated (this goes into the synced state)
export function crewSummary(S) {
  const f = crewFlag(S);
  return { level: f.level, base: f.base ?? null, now: f.now ?? null, days: f.days.slice(-30).map((d) => (d.hidden ? { day: d.day, hidden: true } : { day: d.day, n: d.n, coh: d.coh, cohSd: d.cohSd, sup: d.sup, tension: d.tension })) };
}

export function openCrew(push) { const app = A(); (push ? app.sub : app.openPanel)(L("Crew check-in", "Starea echipajului"), render, { wide: true }); }
export function cohChart(days, w = 560, h = 120) {
  const vis = days.filter((d) => !d.hidden); if (vis.length < 2) return "";
  const x = (i) => 10 + (i / (days.length - 1)) * (w - 20), y = (v) => h - 14 - ((v - 1) / 6) * (h - 28);
  const pts = days.map((d, i) => (d.hidden ? null : `${x(i)},${y(d.coh)}`)).filter(Boolean).join(" ");
  return `<svg class="nf-crew" viewBox="0 0 ${w} ${h}" role="img" aria-label="${L("Crew cohesion, last days", "Coeziunea echipajului, ultimele zile")}">
    ${[1, 4, 7].map((v) => `<line x1="10" x2="${w - 10}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="0" y="${y(v) + 3}">${v}</text>`).join("")}
    ${days.map((d, i) => (d.hidden ? "" : `<rect x="${x(i) - 2}" width="4" y="${h - 12 - (d.tension / 100) * 30}" height="${(d.tension / 100) * 30}" class="ten"/>`)).join("")}
    ${days.map((d, i) => (d.hidden ? "" : `<line x1="${x(i)}" x2="${x(i)}" y1="${y(Math.min(7, d.coh + d.cohSd))}" y2="${y(Math.max(1, d.coh - d.cohSd))}" class="sd"/>`)).join("")}
    <polyline points="${pts}" class="ln"/></svg>
    <div class="nf-legend"><span><i class="ln"></i>${L("cohesion (crew mean, 1–7)", "coeziune (media echipajului, 1–7)")}</span><span><i class="sd"></i>${L("spread", "dispersie")}</span><span><i class="ten"></i>${L("% reporting tension", "% care raportează tensiune")}</span></div>`;
}
function render(b) {
  const app = A(), S = app.S, f = crewFlag(S), today = (S.crewCheck || []).find((x) => x.day === S.day);
  const scale = (id, lo, hi, v) => `<input type="range" id="${id}" min="1" max="7" step="1" value="${v}" aria-label="${lo} – ${hi}"><span class="nf-ends"><em>${lo}</em><em>${hi}</em></span>`;
  b.innerHTML = `<div class="nf-note">${L("Anonymous: your answer is mixed with the crew's. Trends appear only for days with at least 3 answers, and no one, including the psychologist, sees who answered what.", "Anonim: răspunsul tău se amestecă cu al echipajului. Tendințele apar doar pentru zilele cu cel puțin 3 răspunsuri și nimeni, nici psihologul, nu vede cine ce a răspuns.")}</div>
    <div class="card"><h3>${L("Today", "Azi")}</h3><div class="nf-form">
      <label>${L("How well did the crew work together today?", "Cât de bine a lucrat echipajul împreună azi?")}${scale("cr-coh", L("badly", "prost"), L("very well", "foarte bine"), today?.coh ?? 5)}</label>
      <label>${L("I felt supported by the others", "M-am simțit sprijinit de ceilalți")}${scale("cr-sup", L("not at all", "deloc"), L("completely", "complet"), today?.sup ?? 5)}</label>
      <label>${L("Any tension or conflict?", "Vreo tensiune sau conflict?")} <select id="cr-ten"><option value="0">${L("None", "Niciuna")}</option><option value="1" ${today?.ten === 1 ? "selected" : ""}>${L("Some", "Puțină")}</option><option value="2" ${today?.ten === 2 ? "selected" : ""}>${L("Serious", "Serioasă")}</option></select></label>
      <label>${L("Hours spent with the crew", "Ore petrecute cu echipajul")} <input type="number" id="cr-hrs" min="0" max="16" step="0.5" value="${today?.hrs ?? 4}"></label></div>
      <button class="primary" id="cr-save">${today ? L("Update", "Actualizează") : L("Send anonymously", "Trimite anonim")}</button></div>
    <div class="card"><h3>${L("Crew trend (anonymous)", "Tendința echipajului (anonim)")}</h3>${cohChart(f.days.slice(-30))}
      ${f.level ? `<div class="nf-flag lv${f.level}"><b>${f.level >= 2 ? L("Early warning: team strain", "Avertizare timpurie: tensiune în echipă") : L("Worth watching", "De urmărit")}</b><ul>${f.reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
        <p class="small">${L("Ideas that help crews in analogs: a shared meal without work talk, a crew debrief led by someone other than the commander, swapping a task pairing for a week.", "Idei care ajută echipajele în analogi: o masă împreună fără discuții de lucru, o discuție condusă de altcineva decât comandantul, schimbarea perechilor de lucru pentru o săptămână.")}</p></div>`
        : `<p class="muted small">${L("No early-warning signs in the crew trend.", "Niciun semn de avertizare în tendința echipajului.")}</p>`}</div>`;
  b.querySelector("#cr-save").onclick = () => {
    const e = { day: S.day, coh: +b.querySelector("#cr-coh").value, sup: +b.querySelector("#cr-sup").value, ten: +b.querySelector("#cr-ten").value, hrs: Math.max(0, Math.min(16, +b.querySelector("#cr-hrs").value || 0)) };
    S.crewCheck = (S.crewCheck || []).filter((x) => x.day !== S.day); S.crewCheck.push(e); S.crewCheck = S.crewCheck.slice(-200);
    S.crew = crewSummary(S);
    app.logAct("crew", L("Crew check-in sent (anonymous)", "Starea echipajului trimisă (anonim)"), "ok");
    if (!S.daily.got.crew) { S.daily.got.crew = true; app.addCoins(5, L("Crew check-in", "Starea echipajului")); }
    app.save(); render(b);
  };
}
