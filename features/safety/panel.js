/* Safety watch panel (Lab): turn it on, see what it sees right now, teach it the real rooms, try an alarm. */
import * as SW from "./watch.js";

const A = () => window.NABU_APP;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (x) => (x == null ? "–" : (x * 100).toFixed(x < 0.01 ? 2 : 1) + "%");

export function openSafety(push) { const app = A(); (push ? app.sub : app.openPanel)("Safety watch", render, { wide: true }); }

function render(b) {
  const app = A();
  let typed = "";
  const paint = () => {
    typed = b.querySelector("#sw-room")?.value ?? typed;
    const s = SW.status(), on = s.running;
    b.innerHTML = `<div class="sw">
      <p class="cg-lead">Watches over you and the base with this device's camera, microphone and motion sensor. Everything is analysed on this device; nothing is recorded or sent unless there is an emergency.</p>
      <section class="sw-hero ${on ? "on" : ""}">
        <div><span class="cg-kicker">${on ? "On · watching" : "Off"}</span>
          <h3>${on ? (s.loading ? `Loading the ${s.loading}…` : s.person ? "You are in view" : "Nobody in view") : "Turn on the safety watch"}</h3>
          <p>${on ? "Faints and falls, fire, crashes and strong shaking raise an alarm. A faint first asks “Are you OK?” for 15 seconds." : "It needs the camera, and the microphone to hear alarms and crashes."}</p></div>
        <button class="${on ? "secondary" : "primary cg-start"}" id="sw-toggle">${on ? "Turn off" : "Turn on"}</button>
      </section>
      ${s.error ? `<div class="nf-flag lv2"><b>${esc(s.error)}</b></div>` : ""}
      ${on ? `<div class="sw-live">
        ${tile("Body", s.person ? (s.posture === "down" ? "down" : "upright") : "not in view", s.posture === "down" ? 1 : 0)}
        ${tile("Still for", s.stillFor ? Math.round(s.stillFor / 1000) + " s" : "–", s.fall === "dropped" ? 1 : 0)}
        ${tile("Faint / fall", { watching: "watching", dropped: "fast drop seen", fallen: "alarm" }[s.fall] || "–", s.fall === "fallen" ? 2 : s.fall === "dropped" ? 1 : 0)}
        ${tile("Sound", s.mic ? s.sound || "listening" : "mic off", 0)}
        ${tile("Flame flicker", pct(s.flicker), s.fireFor ? 1 : 0)}
        ${tile("Shaking", s.shake != null ? s.shake.toFixed(1) + " px" : "–", s.shake > 1.5 ? 1 : 0)}
        ${tile("Motion sensor", s.motion ? (s.motionRms || 0).toFixed(1) + " m/s²" : "none on this device", 0)}
        ${tile("Room", s.room || (s.rooms.length ? "not recognised" : "not taught yet"), 0)}
      </div>` : ""}
      ${s.lastAlarm ? `<div class="nf-flag lv2"><b>Last alarm: ${esc(s.lastAlarm.event)}${s.lastAlarm.room ? " in " + esc(s.lastAlarm.room) : ""}</b> · ${new Date(s.lastAlarm.at).toLocaleTimeString("en-GB")} · photo, room and video sent to the crew and the psychologist.</div>` : ""}
      <h3 class="cg-h">Teach it your real rooms</h3>
      <div class="card sw-rooms">
        <p class="muted small">Stand where the camera usually is in each room, type its name and take a reference. Two or three from different angles work best. An alarm then says which real room it happened in. The references stay on this device as numbers, not pictures.</p>
        <div class="sw-teach"><input id="sw-room" placeholder="Room name, e.g. Bedroom" maxlength="30" ${on ? "" : "disabled"}><button class="primary" id="sw-take" ${on ? "" : "disabled"}>Take a reference</button></div>
        ${on ? "" : `<p class="muted small">Turn the watch on first.</p>`}
        <div class="sw-roomlist">${s.rooms.length ? s.rooms.map((r) => `<span class="sw-room">${esc(r.name)} <small>${r.shots} ref${r.shots > 1 ? "s" : ""}</small><button data-forget="${esc(r.name)}" aria-label="Forget ${esc(r.name)}">×</button></span>`).join("") : `<span class="muted small">No rooms yet.</span>`}</div>
      </div>
      <h3 class="cg-h">What it detects</h3>
      <div class="sw-what">
        <div><b>Faint or fall</b><span>A fast drop of the head and shoulders, then lying or slumped, then still for 5 s (a few small jerks allowed, as in a real faint). Sitting down, bending over or lying down slowly does not count. A thud or a device impact makes it surer.</span></div>
        <div><b>Fire</b><span>Flickering flame colours on camera for 3 s, or a smoke or fire alarm heard. A red object or a change of lighting does not count.</span></div>
        <div><b>Crash</b><span>Breaking glass, a crash or an explosion heard.</span></div>
        <div><b>Shaking</b><span>The device or the whole camera picture shaking hard for 2 s.</span></div>
      </div>
      <h3 class="cg-h">Try it</h3>
      <div class="sw-sim">${[["faint", "Simulate a faint"], ["fire", "Simulate fire"], ["crash", "Simulate a crash"], ["shaking", "Simulate shaking"]].map(([k, n]) => `<button class="secondary" data-sim="${k}">${n}</button>`).join("")}
        <button class="ghost" id="sw-motion">Allow the motion sensor (phone / tablet)</button></div>
      <p class="muted small">A simulation runs the real alarm: the question, then the photo, the room and the video to the crew and the psychologist (marked “simulated”).</p>
      <div class="nf-note">Sent only in an emergency, end-to-end encrypted, kept 24 hours: one photo of the last position, the real room, what was detected, and a 16-second video with sound (8 s before, 8 s after). The psychologist never sees the camera at any other time.</div>
    </div>`;
    if (b.querySelector("#sw-room")) b.querySelector("#sw-room").value = typed;
    b.querySelector("#sw-toggle").onclick = async (e) => { e.target.disabled = true; if (SW.status().running) SW.stop(); else await SW.start({ mic: true }); paint(); };
    b.querySelector("#sw-take")?.addEventListener("click", async () => { const n = b.querySelector("#sw-room").value; if (!n.trim()) return b.querySelector("#sw-room").focus();
      const ok = await SW.teachRoom(n).catch(() => false); if (ok) { typed = ""; b.querySelector("#sw-room").value = ""; } app.toast(ok ? `Reference saved for “${n.trim()}”.` : "Could not take a reference (model not loaded yet?)."); paint(); });
    b.querySelectorAll("[data-forget]").forEach((x) => (x.onclick = () => { SW.forgetRoom(x.dataset.forget); paint(); }));
    b.querySelectorAll("[data-sim]").forEach((x) => (x.onclick = () => { app.close(); setTimeout(() => SW.simulate(x.dataset.sim), 300); }));
    b.querySelector("#sw-motion").onclick = () => SW.enableMotion().then(() => app.toast("Motion sensor on (if this device has one)."));
  };
  const tile = (k, v, lv) => `<div class="sw-tile lv${lv}"><span>${k}</span><b>${esc(v)}</b></div>`;
  paint();
  // live: refresh the readout, but never while typing a room name
  const off = SW.onStatus(() => { if (document.activeElement?.id !== "sw-room" && b.isConnected) paint(); });
  app.setCleanup(off);
}
