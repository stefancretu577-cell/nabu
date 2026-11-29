/* End-to-end test of the features in a real browser (tools/test.html?t=features-test.js).
   Loads the game in test mode in an iframe, opens every module, plays two tasks with simulated clicks, saves a sleep log,
   a crew check-in and a thought record, then opens the psychologist console and checks the new box is there and
   that nothing typed reached it. Fails on any uncaught error in either page. */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = f(); if (v) return v; } catch {} await wait(100); } return null; }
function frame(src) {
  return new Promise((ok) => { const f = document.createElement("iframe"); f.style.cssText = "width:1280px;height:800px;position:absolute;left:-3000px"; f.src = src; f.onload = () => ok(f); document.body.append(f); });
}

export async function run() {
  if (typeof window === "undefined") return { pass: true, text: "Features test\n  (skipped: needs a browser)\nPASS" };
  const out = [], fails = [], errors = [];
  const check = (name, ok, extra = "") => { out.push(`  ${ok ? "ok  " : "FAIL"} ${name}${extra ? " · " + extra : ""}`); if (!ok) fails.push(name); };
  localStorage.clear();
  const f = await frame("../index.html?test");
  const w = f.contentWindow, d = f.contentDocument;
  w.addEventListener("error", (e) => errors.push("game: " + (e.message || e.error)));
  w.addEventListener("unhandledrejection", (e) => errors.push("game: " + (e.reason && e.reason.message || e.reason)));
  const F = await until(() => w.NABU_FEATURES);
  check("features load", !!F);
  if (!F) return { pass: false, text: ["Features test", ...out, "FAIL"].join("\n") };
  const A = w.NABU_APP, body = () => d.querySelector("#panel-body"), title = () => d.querySelector("#panel-title")?.textContent || "";
  check("Lab button in the top bar", !!d.querySelector("#hud-lab"));

  F.openLab(); await wait(200);
  check("Lab opens with all modules", !!(await until(() => d.querySelectorAll("#panel-body [data-mod]").length === 8, 4000)), title());
  for (const [name, open] of [["cognition", F.openCognition], ["sleep", F.openSleep], ["crew", F.openCrew], ["body map", F.openBodyMap], ["self-care", F.openCountermeasures]]) {
    open(false); await wait(400); check(`${name} panel renders`, (body()?.textContent || "").length > 80, title());
  }
  F.openBodyMap(false); await wait(400);
  check("body map draws regions from the live feed", !!(await until(() => d.querySelectorAll(".nf-body .rg").length === 7, 3000)));
  check("digital twin table has scan and daily rows", d.querySelectorAll("#bm-twin tbody tr").length === 11);
  const concept = d.querySelector("#bm-q"); concept.checked = true; concept.dispatchEvent(new Event("change")); await wait(1300);
  check("future-sensor concept shows a brain map labelled as concept", !!d.querySelector(".nf-brain .nf-concept"));

  // one Brain check menu: the medical-lab "Cognitive tests" opens it too, and the check-in button starts today's first game
  A.openTests(false); await wait(300);
  check("Cognitive tests opens the Brain check menu", title() === "Brain check" && !!d.querySelector("#cg-start"), title());
  d.querySelector("#cg-start").click(); await wait(300);
  check("Start today's check-in opens the first game with how-to-play", !!d.querySelector(".cg-how") && !!d.querySelector("#nf-go"), title());
  // play "Target taps": 16 clicks on the target
  const coins0 = A.S.coins;
  F.openCognition(false); await wait(200); d.querySelector('[data-play="tapping"]').click(); await wait(200); d.querySelector("#nf-go").click(); await wait(100);
  for (let i = 0; i < 16; i++) { d.querySelector(".nf-dot")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await wait(20); }
  await wait(200);
  check("tapping task stores one numeric result", A.S.cog?.filter((c) => c.t === "tapping").length === 1 && typeof A.S.cog.find((c) => c.t === "tapping").v === "number");
  check("coins for taking part (+10)", A.S.coins === coins0 + 10, `${coins0} → ${A.S.coins}`);
  // play "Oxygen tanks": store every tank straight away (a score of 0 still pays)
  F.openCognition(false); await wait(200); d.querySelector('[data-play="risk"]').click(); await wait(200); d.querySelector("#nf-go").click(); await wait(100);
  // store every tank without pumping (a pump can burst a tank at random, which would make the test flaky)
  for (let i = 0; i < 10; i++) { d.querySelector('[data-k="store"]')?.click(); await wait(20); }
  await wait(200);
  check("risk task stores a result", A.S.cog?.some((c) => c.t === "risk"));
  check("same coins for a low score as for a high one", A.S.coins === coins0 + 20, `${A.S.coins}`);
  // playing again the same day still counts for the trend, but pays nothing
  F.openCognition(false); await wait(200); d.querySelector('[data-play="tapping"]').click(); await wait(200); d.querySelector("#nf-go").click(); await wait(100);
  for (let i = 0; i < 16; i++) { d.querySelector(".nf-dot")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await wait(10); }
  await wait(200);
  check("a second run the same day: counted, not paid again", A.S.cog.filter((c) => c.t === "tapping").length === 2 && A.S.coins === coins0 + 20);

  F.openSleep(false); await wait(200); d.querySelector("#sl-bed").value = "23:30"; d.querySelector("#sl-wake").value = "05:00"; d.querySelector("#sl-save").click(); await wait(200);
  check("sleep log saved as numbers", A.S.sleepLog?.slice(-1)[0]?.dur === 5.5);
  F.openCrew(false); await wait(200); d.querySelector("#cr-coh").value = "2"; d.querySelector("#cr-save").click(); await wait(200);
  check("crew check-in saved and aggregated", A.S.crewCheck?.length === 1 && A.S.crew && Array.isArray(A.S.crew.days));
  F.openCountermeasures(false); await wait(200); d.querySelector('[data-cm="cbt"]').click(); await wait(200);
  d.querySelectorAll("[data-s]").forEach((t) => (t.value = "TYPED-SECRET private thought"));
  d.querySelector("#cm-done").click(); await wait(300);
  check("thought record logs the option, not the text", A.S.cm?.slice(-1)[0]?.kind === "cbt" && !JSON.stringify(A.S).includes("TYPED-SECRET") && !localStorage.getItem("nabu.cm.private"));

  w.NABU_FEATURES.startPitch(); await wait(300);
  check("pitch mode opens with 9 steps", /1 \/ 9/.test(d.querySelector(".nf-pitch")?.textContent || ""));
  d.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); w.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); await wait(100);
  check("Esc ends pitch mode", !d.querySelector(".nf-pitch"));

  // the psychologist's console in the same browser
  A.save(); F.summaries();
  const g = await frame("../doctor.html");
  g.contentWindow.addEventListener("error", (e) => errors.push("console: " + (e.message || e.error)));
  const box = await until(() => g.contentDocument.querySelector(".nf-console"), 6000);
  check("console shows the trends & early-warnings box", !!box);
  check("console box has cognition, sleep, crew, body and self-care", box && box.querySelectorAll(".nf-sec").length === 5);
  check("nothing typed reaches the console", !g.contentDocument.body.textContent.includes("TYPED-SECRET"));

  check("no uncaught errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  f.remove(); g.remove(); localStorage.clear();
  const pass = !fails.length;
  return { pass, text: ["Features test", ...out, pass ? "PASS" : `FAIL (${fails.length})`].join("\n") };
}
