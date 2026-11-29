/* Psychologist console extension (doctor.html). Adds one box under the live astronaut's dashboard with:
   cognition drift against the personal baseline, sleep and workload, the anonymous crew trend with its early warning,
   body-twin flags and self-care use. It reads only the synced state, which is numbers and flags by construction
   (sync-filter.js): never journal text, questionnaire answers, typed text or camera images. */
import { L } from "./i18n.js";
import { cogDrift, sparkSVG } from "./cognition.js";
import { sleepStats, workloadStats } from "./sleep.js";
import { cohChart } from "./crew.js";
import { twinDrift } from "./bodymap.js";

const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "features/features.css"; document.head.append(css);
const shim = document.createElement("style");
shim.textContent = `:root{--canyon:var(--teal);--canyon-dim:#1f6f66;--good:#6fd38f;--font-mono:var(--fm);--font-display:var(--fd);--font-body:var(--fb)}
  .nf-console .nf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
  .nf-console h3{font:600 13px var(--fd);letter-spacing:.04em;text-transform:uppercase;color:var(--fg2);margin:0 0 6px}
  .nf-console .nf-sec{background:var(--s2);border:1px solid var(--bd);border-radius:10px;padding:10px 12px;display:grid;gap:6px;align-content:start}
  .nf-console .nf-alerts{display:grid;gap:6px;margin-bottom:10px}.nf-console .nf-alerts div{padding:8px 10px;border-radius:8px;border:1px solid var(--bd2);font-size:13px}
  .nf-console .nf-alerts .lv2{border-color:rgba(223,111,111,.6);background:rgba(223,111,111,.08)}.nf-console .nf-alerts .lv1{border-color:rgba(214,164,70,.6);background:rgba(214,164,70,.07)}
  .nf-console .nf-table td,.nf-console .nf-table th{font-size:12px;padding:3px 5px}`;
document.head.append(shim);

const r1 = (x) => Math.round(x * 10) / 10;
const TAG = (lv, ready = true) => `<span class="nf-tag ${ready ? ["ok", "warn", "bad"][lv || 0] : "info"}">${ready ? [L("steady"), L("watch"), L("drift")][lv || 0] : L("baseline")}</span>`;
const CM = { breath: L("breathing"), light: L("light"), pst: L("problem-solving"), cbt: L("thought record"), exercise: L("exercise") };

window.NABU_CONSOLE_EXT = function (main, { live, S }) {
  if (!live || !S || !main) return;
  const cog = cogDrift(S), sl = sleepStats(S), wl = workloadStats(S), crew = S.crew, twin = twinDrift(S);
  const alerts = [];
  cog.filter((d) => d.ready && d.level >= 1).forEach((d) => alerts.push({ lv: d.level, t: `${L("Cognition")} · ${L(...d.name)}: ${d.level >= 2 ? L("drift from personal baseline") : L("off the usual range")} (z ${r1(d.adverse)})` }));
  if (crew && crew.level) alerts.push({ lv: crew.level, t: `${L("Crew")} · ${crew.level >= 2 ? L("early warning: team strain") : L("cohesion worth watching")} (${crew.base} → ${crew.now})` });
  if (sl && (sl.debt >= 6 || sl.avgDur < 6)) alerts.push({ lv: 1, t: `${L("Sleep")} · ${sl.avgDur} h ${L("average")}, ${sl.debt} h ${L("debt this week")}` });
  twin.filter((d) => d.ready && d.level >= 2).forEach((d) => alerts.push({ lv: 1, t: `${L("Body twin")} · ${L(...d.n)} ${L("away from baseline (trend, not diagnosis)")}` }));
  const cmLast = (S.cm || []).filter((x) => x.day > (S.day || 1) - 7);
  const box = document.createElement("div"); box.className = "box nf-console";
  box.innerHTML = `<h2>${L("Trends & early warnings")} <em>${L("numbers only · personal baseline")}</em></h2>
    ${alerts.length ? `<div class="nf-alerts">${alerts.sort((a, b) => b.lv - a.lv).map((a) => `<div class="lv${a.lv}">${a.t}</div>`).join("")}</div>` : `<p class="empty">${L("No drift or early-warning flags.")}</p>`}
    <div class="nf-grid">
      <div class="nf-sec"><h3>${L("Cognition vs own baseline")}</h3><table class="nf-table"><tbody>
        ${cog.map((d) => `<tr><td>${L(...d.name)}</td><td>${sparkSVG(d.series.slice(-14), d.base, d.dir, 100, 22)}</td><td class="mono">${d.ready && d.sessions ? r1(d.ewma) + " " + d.unit : "–"}</td><td>${TAG(d.level, d.ready)}</td></tr>`).join("")}
      </tbody></table></div>
      <div class="nf-sec"><h3>${L("Sleep & workload (7 days)")}</h3>
        ${sl ? `<div class="nf-kpis"><div><b>${sl.avgDur} h</b><span>${L("sleep")}</span></div><div><b>${sl.debt} h</b><span>${L("debt")}</span></div><div><b>±${sl.regularity}′</b><span>${L("regularity")}</span></div><div><b>${sl.quality}/5</b><span>${L("quality")}</span></div>
          ${wl ? `<div><b>${wl.tlx}</b><span>TLX</span></div><div><b>${wl.hours} h</b><span>${L("work/day")}</span></div>` : ""}</div>` : `<p class="empty">${L("No sleep log yet.")}</p>`}</div>
      <div class="nf-sec"><h3>${L("Crew cohesion (anonymous, ≥3 answers/day)")}</h3>${crew && crew.days ? cohChart(crew.days, 420, 110) : `<p class="empty">${L("No crew data yet.")}</p>`}</div>
      <div class="nf-sec"><h3>${L("Body twin (trend and flag, not diagnosis)")}</h3><table class="nf-table"><tbody>
        ${twin.map((d) => `<tr><td>${L(...d.n)}</td><td>${sparkSVG(d.series.slice(-14), d.base, d.dir, 90, 20)}</td><td>${TAG(d.level, d.ready)}</td></tr>`).join("")}</tbody></table></div>
      <div class="nf-sec"><h3>${L("Self-care used (7 days)")}</h3>
        ${cmLast.length ? `<p>${Object.entries(cmLast.reduce((m, x) => ((m[x.kind] = (m[x.kind] || 0) + 1), m), {})).map(([k, n]) => `${CM[k] || k} <b>×${n}</b>`).join(" · ")}</p>
          ${cmLast.some((x) => x.before != null) ? `<p class="small">${L("Thought-record rating, before → after")}: ${cmLast.filter((x) => x.before != null).map((x) => `${x.before}→${x.after}`).join(", ")}</p>` : ""}` : `<p class="empty">${L("None this week.")}</p>`}
        <p class="small" style="color:var(--mut)">${L("Which option was used and 0–100 ratings only. What the astronaut writes stays on the tablet.")}</p></div>
    </div>`;
  const dl = +localStorage.getItem("nabu.delayMin") || 0;
  box.insertAdjacentHTML("beforeend", `<div class="nf-row small" style="margin-top:8px;color:var(--mut)"><span>${L("Earth link delay (demo) for messages from this console")}</span>
    <span class="nf-seg">${[0, 5, 10, 20].map((m) => `<button data-delay="${m}" class="${dl === m ? "on" : ""}">${m ? m + " min" : L("off")}</button>`).join("")}</span></div>`);
  box.querySelectorAll("[data-delay]").forEach((x) => (x.onclick = () => { localStorage.setItem("nabu.delayMin", x.dataset.delay); window.NABU_SYNC?.setDelay?.(+x.dataset.delay); box.querySelectorAll("[data-delay]").forEach((y) => y.classList.toggle("on", y === x)); }));
  main.append(box);
};
// emergency videos: from this browser (same device) or downloaded through the encrypted link, then played here
import { getClip, putClip, sweep } from "./safety/clips.js";
const urls = new Map(), tries = new Map();
window.NABU_CLIPS = {
  async fill(root) {
    for (const el of root.querySelectorAll("[data-clip]")) {
      const id = el.dataset.clip;
      let url = urls.get(id);
      if (!url) {
        let blob = await getClip(id).catch(() => null);
        if (!blob && window.NABU_SYNC?.fetchClip) { blob = await NABU_SYNC.fetchClip(id).catch(() => null); if (blob) await putClip(id, blob).catch(() => {}); }
        if (blob) { url = URL.createObjectURL(blob); urls.set(id, url); }
      }
      if (url) el.innerHTML = `<video controls playsinline preload="metadata" src="${url}" aria-label="Emergency video, 8 s before and 8 s after the alarm"></video>`;
      else { const n = (tries.get(id) || 0) + 1; tries.set(id, n); el.textContent = n > 40 ? "Video not available" : "Video arriving…"; if (n <= 40) setTimeout(() => el.isConnected && window.NABU_CLIPS.fill(el.parentElement), 4000); }
    }
  },
};
sweep().catch(() => {});
// the emergency list may have been drawn before this module loaded: fill its videos now
{ const inc = document.querySelector("#incidents"); if (inc) window.NABU_CLIPS.fill(inc); }
// make the console redraw now that the extension is here
window.dispatchEvent(new StorageEvent("storage", { key: "nabu.en.v2" }));
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
