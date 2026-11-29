/* Safety watch, end to end, in a real browser with Chrome's fake camera and microphone (python3 tools/run-live.py).
   Three short phases, each with its own copy of the game (in headless Chrome the game page stalls after ~45 s, also
   without the safety watch, so no phase runs that long):
     A. fire alarm → message, photo, event, video; a suspected faint that is answered sends nothing
     B. teach a real room → an unanswered faint sends the alarm with the photo of the last position and that room
     C. the psychologist's console (as on another device): both alarms listed, both videos play
   Needs the network for the MediaPipe models. */
import { getClip } from "../features/safety/clips.js";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await f(); if (v) return v; } catch {} await wait(200); } return null; }
const frame = (src) => new Promise((ok) => { const f = document.createElement("iframe"); f.style.cssText = "width:1200px;height:800px;position:absolute;left:-3000px"; f.allow = "camera; microphone"; f.src = src; f.onload = () => ok(f); document.body.append(f); });
const msgOf = (w, since, kind) => { const m = JSON.parse(w.localStorage.getItem("nabu.crew.msg") || "null"); return m && m.t >= since && m.kind === kind ? m : null; };

export async function run() {
  if (typeof window === "undefined") return { pass: true, text: "Safety watch (live)\n  (skipped: needs a browser)\nPASS" };
  const out = [], fails = [], errors = [];
  const check = (name, ok, extra = "") => { out.push(`  ${ok ? "ok  " : "FAIL"} ${name}${extra ? " · " + extra : ""}`); if (!ok) fails.push(name);
    if (location.search.includes("post=1")) fetch("http://127.0.0.1:8798/progress", { method: "POST", mode: "no-cors", body: out[out.length - 1] }).catch(() => {}); };
  const game = async () => {
    const f = await frame("../index.html?test"), w = f.contentWindow;
    w.addEventListener("error", (e) => errors.push(String(e.message || e.error)));
    const SW = await until(() => w.NABU_SAFETY, 10000); if (!SW) return { f, w };
    await SW.start({ mic: true }); await until(() => SW.status().running && !SW.status().loading && SW.status().person !== undefined, 30000);
    return { f, w, d: f.contentDocument, SW };
  };
  localStorage.clear();

  // A. fire, and an answered faint
  let { f, w, d, SW } = await game();
  check("starts with the (fake) camera and microphone, body model loaded", !!SW && SW.status().running && SW.status().mic && !SW.status().loading, SW ? SW.status().error || "" : "no watch");
  if (!SW) return { pass: false, text: ["Safety watch (live)", ...out, "FAIL"].join("\n") };
  await wait(4000);
  let t0 = Date.now(); SW.simulate("fire");
  const fire = await until(() => msgOf(w, t0, "hazard"), 5000);
  check("fire alarm sent to the crew at once", !!fire, fire ? fire.why : "");
  check("…with a photo, the event and a clip id", fire && fire.snapshot?.startsWith("data:image/jpeg") && fire.event === "fire" && !!fire.clipId);
  check("…and never the room shown in the game", fire && !/Health console|Lyra Base|Base overview|Living|Bedroom/.test(fire.where || ""), fire ? fire.where : "");
  check("the astronaut is asked if they are safe", !!d.querySelector(".sw-ask"));
  d.querySelector(".sw-ask")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  const clip1 = fire ? await until(() => getClip(fire.clipId), 15000) : null;
  check("a video of the moments before and after is saved", !!clip1 && clip1.size > 20000, clip1 ? Math.round(clip1.size / 1024) + " KB, " + clip1.type : "none");
  const last = w.localStorage.getItem("nabu.crew.msg"); SW.simulate("faint");
  const asked = await until(() => d.querySelector(".sw-ask"), 3000);
  check("a suspected faint asks “Are you OK?” first", !!asked && /OK/.test(asked.textContent));
  asked?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await wait(500);
  check("answering it sends no alarm", w.localStorage.getItem("nabu.crew.msg") === last && !d.querySelector(".sw-ask"));
  SW.stop(); f.remove();

  // B. teach a room, then a faint nobody answers
  ({ f, w, d, SW } = await game());
  const taught = await Promise.race([SW.teachRoom("Bedroom").catch((e) => String(e)), wait(30000).then(() => "timed out")]);
  check("teaching a real room from the camera works", taught === true, String(taught));
  t0 = Date.now(); SW.simulate("faint");
  const faint = await until(() => msgOf(w, t0, "incap"), 20000);
  check("an unanswered faint sends the alarm after 15 s", !!faint && faint.t - t0 >= 14000, faint ? Math.round((faint.t - t0) / 1000) + " s" : "");
  check("…with the photo of the last position and the real room", faint && faint.snapshot?.startsWith("data:image/jpeg") && faint.room === "Bedroom" && faint.where === "Bedroom", faint ? `${faint.where} (${faint.roomScore})` : "");
  const clip2 = faint ? await until(() => getClip(faint.clipId), 15000) : null;
  check("…and its video is saved", !!clip2 && clip2.size > 20000, clip2 ? Math.round(clip2.size / 1024) + " KB" : "none");
  SW.stop(); f.remove();

  // C. the psychologist's console: both alarms and both videos
  const g = await frame("../doctor.html");
  g.contentWindow.addEventListener("error", (e) => errors.push("console: " + String(e.message || e.error)));
  // the console normally gets the alarms through the live link; here, replay them the way the link delivers them
  for (const m of [fire, faint].filter(Boolean)) { try { new BroadcastChannel("nabu-crew").postMessage(m); } catch {} await wait(300); }
  const inc = await until(() => g.contentDocument.querySelectorAll("#incidents .inc").length >= 2 && g.contentDocument.querySelector("#incidents"), 8000);
  check("the console lists both alarms (fire, faint in the Bedroom)", !!inc && /Possible faint · Bedroom/.test(inc.textContent) && /Fire/.test(inc.textContent), inc ? [...inc.querySelectorAll(".inc b")].map((b) => b.textContent).join(" | ") : "");
  const vids = await until(() => g.contentDocument.querySelectorAll("#incidents video").length >= 2, 12000);
  check("the console plays both videos", !!vids);
  check("no uncaught errors", errors.length === 0, errors.slice(0, 2).join(" | "));
  g.remove(); localStorage.clear();
  const pass = !fails.length;
  return { pass, text: ["Safety watch (live)", ...out, pass ? "PASS" : `FAIL (${fails.length})`].join("\n") };
}
