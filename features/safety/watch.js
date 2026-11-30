/* Safety watch: watches over the astronaut and the habitat with the device's own sensors, on the device.
   - camera  → body pose (MediaPipe Pose, on device) for faints and falls; flame colour + flicker for fire; whole-picture
               shake; a still of the last position; recognises the REAL room from photos the crew taught it
   - mic     → YAMNet sound events (on device): smoke / fire alarm, crash, glass, explosion, thud, scream
   - motion  → free fall + impact, shaking (phones and tablets)
   A faint or fall asks "Are you OK?" first (15 s). With no answer, and for fire, crash or shaking straight away, it
   sends an emergency: the still of the last position, the real room, what was detected and why, then a short video
   with sound (8 s before + 8 s after), end-to-end encrypted, to the crew and the psychologist. Kept 24 h.
   Nothing else is recorded or sent: the camera, microphone and motion streams are analysed here and dropped.
   Room photos stay on this device as numbers (image embeddings), not pictures. */
import { createFallDetector, createMotionDetector, createShakeDetector, createFireDetector, profiles, soundGroups, SOUND_MIN, matchRoom, roomFingerprint } from "./detect.js";
import { putClip, sweep } from "./clips.js";

const MP = "0.10.14", VISION = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP}`, AUDIO = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MP}`;
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const EMB_MODEL = "https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite";
const YAMNET = "https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite";
const ROOMS_KEY = "nabu.rooms", ON_KEY = "nabu.safety.on";
const PRE_MS = 8000, POST_MS = 8000, ASK_MS = 15000, HAZARD_COOLDOWN = 90000;
const LABEL = { faint: "Possible faint", fall: "Fall", fire: "Fire", crash: "Crash or breaking", shaking: "Strong shaking", impact: "Hard impact" };

const W = { running: false, listeners: new Set(), status: {}, sound: {}, last: {}, rooms: load(ROOMS_KEY, []).filter((r) => Array.isArray(r.refs)) };
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
const emit = () => W.listeners.forEach((f) => { try { f(W.status); } catch {} });
const app = () => window.NABU_APP;

/* ───────── models (loaded on first use, cached by the service worker) ───────── */
let visionP = null, audioP = null;
const vision = () => (visionP ||= import(VISION).then(async (mp) => ({ mp, files: await mp.FilesetResolver.forVisionTasks(`${VISION}/wasm`) })));
async function poseModel() {
  const { mp, files } = await vision();
  const opt = (d) => ({ baseOptions: { modelAssetPath: POSE_MODEL, delegate: d }, runningMode: "VIDEO", numPoses: 1 });
  // CPU first: the lite model easily keeps up with 10 frames a second, and it never competes with video playback for
  // the graphics processor (a shared GPU stalled whole pages in testing). GPU only if CPU is not available.
  try { return await mp.PoseLandmarker.createFromOptions(files, opt("CPU")); } catch { return mp.PoseLandmarker.createFromOptions(files, opt("GPU")); }
}
let embP = null;
// its own canvas: without one, the task has no graphics context to read pictures from (MediaPipe "activeTexture" error)
const embedder = () => (embP ||= vision().then(({ mp, files }) => mp.ImageEmbedder.createFromOptions(files, { baseOptions: { modelAssetPath: EMB_MODEL, delegate: "CPU" },
  canvas: document.createElement("canvas"), runningMode: "IMAGE", quantize: false, l2Normalize: true })).catch((e) => { embP = null; throw e; }));
const audioModel = () => (audioP ||= import(AUDIO).then(async (mp) => mp.AudioClassifier.createFromOptions(await mp.FilesetResolver.forAudioTasks(`${AUDIO}/wasm`), { baseOptions: { modelAssetPath: YAMNET }, maxResults: 6 })));

/* ───────── start / stop ───────── */
export async function start({ mic = true } = {}) {
  if (W.running) return true;
  try {
    W.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: mic ? { echoCancellation: false, noiseSuppression: false } : false });
  } catch (e) {
    if (mic) return start({ mic: false });
    W.status = { error: "The camera is not available: " + (e.message || e.name) }; emit(); return false;
  }
  W.mic = !!W.stream.getAudioTracks().length;
  W.video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, autoplay: true }); W.video.srcObject = W.stream;
  await W.video.play().catch(() => {});
  W.small = Object.assign(document.createElement("canvas"), { width: 80, height: 60 }); W.sctx = W.small.getContext("2d", { willReadFrequently: true });
  W.lastPerson = Object.assign(document.createElement("canvas"), { width: 480, height: 360 }); W.lastPersonAt = 0;
  W.fall = createFallDetector(); W.motion = createMotionDetector(); W.shake = createShakeDetector(); W.fire = createFireDetector(80, 60);
  W.running = true; save(ON_KEY, true);
  W.status = { on: true, mic: W.mic, motion: false, loading: "body model" }; emit();
  poseModel().then((p) => { W.pose = p; W.status.loading = null; emit(); }).catch((e) => { W.status.loading = null; W.status.error = "Body model did not load (offline?): " + e.message; emit(); });
  if (W.mic) startAudio().catch((e) => { W.status.audioError = e.message; emit(); });
  startMotion(); startRecorder();
  W.tick = setInterval(tick, 100); W.n = 0;
  W.roomTimer = setInterval(() => roomNowAsync().catch(() => {}), 10000);
  sweep().catch(() => {});
  return true;
}
export function stop() {
  if (!W.running) return;
  clearInterval(W.tick); clearInterval(W.roomTimer);
  try { W.recorder && W.recorder.state !== "inactive" && W.recorder.stop(); } catch {}
  try { W.proc && W.proc.disconnect(); W.actx && W.actx.close(); } catch {}
  window.removeEventListener("devicemotion", onMotion);
  W.stream.getTracks().forEach((t) => t.stop());
  W.running = false; save(ON_KEY, false); W.status = { on: false }; emit();
}

/* ───────── the main loop: 10 frames a second ───────── */
function tick() {
  const v = W.video; if (!v || v.readyState < 2) return;
  const t = performance.now(); W.n++;
  if (W.pose) {
    let lm = null; try { lm = W.pose.detectForVideo(v, t).landmarks?.[0] || null; } catch {}
    const P = (i) => (lm && lm[i] ? { x: lm[i].x, y: lm[i].y, v: lm[i].visibility ?? 1 } : null);
    const f = { t, person: !!lm && (P(11)?.v ?? 0) > 0.5 && (P(12)?.v ?? 0) > 0.5, nose: P(0), ls: P(11), rs: P(12), lh: P(23), rh: P(24) };
    const risk = (window.__nbmRisk) || {};
    const extra = { thud: recent("thud", 3000) || recent("crash", 3000), impact: recent("impact", 3000), eyesClosed: (risk.closedFor || 0) > 1500 || (risk.faintFor || 0) > 0 };
    if (lm) { W.skin = skinBoxes(lm); W.skinAt = t; }
    const r = W.fall.push(f, extra);
    Object.assign(W.status, { person: f.person, fall: r.state, stillFor: r.stillFor || 0, posture: r.posture ? (r.down ? "down" : "upright") : null });
    if (f.person && t - W.lastPersonAt > 500) { W.lastPerson.getContext("2d").drawImage(v, 0, 0, 480, 360); W.lastPersonAt = t; }
    if (r.fire) personAlarm(r.confidence >= 0.8 || extra.impact ? "fall" : "faint", r.signals, r.confidence);
  }
  if (W.n % 2 === 0) {
    W.sctx.drawImage(v, 0, 0, 80, 60); const img = W.sctx.getImageData(0, 0, 80, 60).data, gray = new Float32Array(80 * 60);
    for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * img[i * 4] + 0.587 * img[i * 4 + 1] + 0.114 * img[i * 4 + 2];
    const fr = W.fire.push(t, img, W.skin && t - W.skinAt < 1000 ? W.skin : []), sh = W.shake.push(t, profiles(gray, 80, 60));
    Object.assign(W.status, { flameFrac: fr.flameFrac, flicker: fr.flickerFrac, fireFor: fr.for, shake: sh.amp });
    if (fr.fire) hazard("fire", [`flickering flame colours for ${Math.round(fr.for / 1000)} s`]);
    if (sh.shaking) hazard("shaking", ["the whole picture is shaking"]);
  }
  if (W.n % 5 === 0) emit();
}
// the face (pose landmarks 0–10) and the hands (15–22) as boxes in 0..1: skin, never looked at for flames
function skinBoxes(lm) {
  const box = (ids, pad) => {
    const p = ids.map((i) => lm[i]).filter((q) => q && (q.visibility ?? 1) > 0.3); if (!p.length) return null;
    const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
    return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad * 1.4, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
  };
  const sw = lm[11] && lm[12] ? Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y) : 0.25;
  return [box([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], sw * 0.45), box([15, 17, 19, 21], sw * 0.3), box([16, 18, 20, 22], sw * 0.3)].filter(Boolean);
}
const recent = (k, ms) => W.last[k] && performance.now() - W.last[k] < ms;

/* ───────── sound (YAMNet on device) ───────── */
async function startAudio() {
  const cls = await audioModel();
  W.actx = new AudioContext(); const src = W.actx.createMediaStreamSource(W.stream);
  W.proc = W.actx.createScriptProcessor(4096, 1, 1); const sr = W.actx.sampleRate; let buf = [];
  W.proc.onaudioprocess = (e) => {
    buf.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    if (buf.reduce((n, b) => n + b.length, 0) < sr) return;                    // about 1 s of sound
    const all = new Float32Array(buf.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of buf) { all.set(b, o); o += b.length; } buf = [];
    let cats = []; try { cats = cls.classify(all, sr)?.[0]?.classifications?.[0]?.categories || []; } catch {}
    const g = soundGroups(cats), t = performance.now();
    W.status.sound = g.top ? `${g.top.name} (${Math.round(g.top.score * 100)}%)` : null;
    for (const k of ["alarm", "crash", "thud", "scream"]) if (g[k] >= SOUND_MIN[k]) { W.sound[k] = (W.sound[k] || []).filter((x) => t - x < 4000).concat(t); W.last[k] = t; }
    if ((W.sound.alarm || []).length >= 2) hazard("fire", ["smoke or fire alarm heard"]);
    if (g.crash >= 0.5) hazard("crash", [`${g.top ? g.top.name : "crash"} heard`]);
  };
  src.connect(W.proc); W.proc.connect(W.actx.destination);   // the processor only runs while connected; it outputs silence
}

/* ───────── device motion (phones, tablets) ───────── */
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  W.status.motion = true;
  const r = W.motion.push({ t: performance.now(), ax: a.x, ay: a.y, az: a.z }); W.status.motionRms = r.rms;
  if (r.events.includes("impact")) W.last.impact = performance.now();
  if (r.events.includes("fall")) W.last.deviceFall = performance.now();
  if (r.events.includes("shaking")) hazard("shaking", ["the device is shaking hard"]);
}
export async function enableMotion() {
  try { if (typeof DeviceMotionEvent !== "undefined" && DeviceMotionEvent.requestPermission) await DeviceMotionEvent.requestPermission(); } catch {}
  startMotion();
}
function startMotion() { window.removeEventListener("devicemotion", onMotion); window.addEventListener("devicemotion", onMotion); }

/* ───────── rolling recording: always the last few seconds, nothing kept unless there is an emergency ─────────
   One recorder for the whole session (no stop/start, which can stall some browsers). It hands over a piece every
   second; the first piece (the file header) is kept, and only the last 30 s of pieces after it, so memory stays small.
   An emergency clip is the header + the pieces from 8 s before the alarm to 8 s after: one playable file. */
function startRecorder() {
  if (typeof MediaRecorder === "undefined") return;
  const type = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
  try {
    const rec = new MediaRecorder(W.stream, { mimeType: type, videoBitsPerSecond: 180000, audioBitsPerSecond: 32000 });
    const session = { chunks: [], type: rec.mimeType || type };
    rec.ondataavailable = (e) => {
      if (!e.data || !e.data.size) return;
      session.chunks.push({ t: performance.now(), blob: e.data });
      if (!W.clipping && session.chunks.length > 34) session.chunks.splice(1, session.chunks.length - 31);
    };
    rec.start(1000); W.recorder = rec; W.session = session;
  } catch (e) { W.status.recError = e.message; }
}
function recordClip() {
  return new Promise((ok) => {
    const s = W.session; if (!s || !W.recorder) return ok(null);
    W.clipping = (W.clipping || 0) + 1; const t0 = performance.now();
    setTimeout(() => {
      W.clipping--;
      const head = s.chunks[0], body = s.chunks.filter((c, i) => i > 0 && c.t >= t0 - PRE_MS && c.t <= t0 + POST_MS + 600);
      ok(head ? new Blob([head.blob, ...body.map((c) => c.blob)], { type: s.type }) : null);
    }, POST_MS + 600);
  });
}

/* ───────── the real room ─────────
   Each reference keeps two descriptions of the picture: a MobileNet embedding when the model is available (best), and a
   model-free fingerprint (colours, layout, edges) that always works. A new picture is compared with the same kind. */
async function describe(source) {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 48 }), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(source, 0, 0, 64, 48);
  const d = { hc: roomFingerprint(g.getImageData(0, 0, 64, 48).data, 64, 48) };
  try {
    const e = await embedder(), c2 = Object.assign(document.createElement("canvas"), { width: 224, height: 168 }), g2 = c2.getContext("2d", { willReadFrequently: true });
    g2.drawImage(source, 0, 0, 224, 168); d.mp = Array.from(e.embed(g2.getImageData(0, 0, 224, 168)).embeddings[0].floatEmbedding);
  } catch { W.noEmbedder = true; }
  return d;
}
function match(d) {
  const useMp = d.mp && W.rooms.every((r) => r.refs.every((x) => x.mp));
  const rooms = W.rooms.map((r) => ({ name: r.name, embs: r.refs.map((x) => (useMp ? x.mp : x.hc)) }));
  return matchRoom(useMp ? d.mp : d.hc, rooms, useMp ? 0.6 : 0.85);
}
export async function teachRoom(name) {
  if (!W.running || !name.trim()) return false;
  const d = await describe(W.video), r = W.rooms.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (r) r.refs = [...r.refs, d].slice(-4); else W.rooms.push({ name: name.trim(), refs: [d] });
  save(ROOMS_KEY, W.rooms); emit(); return true;
}
export function forgetRoom(name) { W.rooms = W.rooms.filter((r) => r.name !== name); save(ROOMS_KEY, W.rooms); emit(); }
export const rooms = () => W.rooms.map((r) => ({ name: r.name, shots: r.refs.length }));
async function roomNowAsync(source) {
  if (!W.running || !W.rooms.length) return (W.status.room = null);
  const m = match(await describe(source || W.video));
  W.status.room = m && m.name ? m.name : null; W.status.roomScore = m ? m.score : null; emit();
  return m;
}
// for monitor.js: the real room, as last recognised (never the room in the game)
export const roomNow = () => W.status.room || null;

/* ───────── alarms ───────── */
function personAlarm(event, signals, confidence) {
  if (W.alarm) return;
  W.alarm = { event, signals, confidence };
  ask(`${LABEL[event]}?`, "Are you OK? Tap anywhere or press any key.", "I'm OK", (answered) => {
    if (answered) { W.alarm = null; W.fall?.reset(); app()?.logAct("checkin", `Safety watch · “Are you OK?” answered (${LABEL[event].toLowerCase()} suspected)`, "warn"); return; }
    emergency(event, signals, confidence).finally(() => { W.alarm = null; W.fall?.reset(); });
  });
}
function hazard(event, signals) {
  const now = performance.now(); if (W.last["h_" + event] && now - W.last["h_" + event] < HAZARD_COOLDOWN) return;
  W.last["h_" + event] = now;
  emergency(event, signals, 0.8);
  ask(LABEL[event], event === "fire" ? "Fire detected. The crew and the psychologist have been alerted. Move away from it and use the extinguisher only if it is small." : "The crew and the psychologist have been alerted. Are you safe?", "I'm safe", () => {});
}
function jpeg(source) {
  const c = Object.assign(document.createElement("canvas"), { width: 480, height: 360 });
  c.getContext("2d").drawImage(source, 0, 0, 480, 360); return c.toDataURL("image/jpeg", 0.72);
}
async function emergency(event, signals, confidence) {
  const person = event === "faint" || event === "fall", id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const photoSrc = person && W.lastPersonAt ? W.lastPerson : W.video;
  let room = null; try { room = await roomNowAsync(photoSrc); } catch {}
  const roomName = room && room.name ? room.name : null;
  const msg = {
    kind: person ? "incap" : "hazard", event, why: signals.join(", "), reason: `${LABEL[event]}: ${signals.join(", ")}.`,
    where: roomName || (W.rooms.length ? "Room not recognised" : "Rooms not set up"), room: roomName, roomScore: room ? Math.round(room.score * 100) / 100 : null,
    signals: signals.slice(0, 8), confidence: Math.round(confidence * 100) / 100, snapshot: W.video && W.video.readyState >= 2 ? jpeg(photoSrc) : null,
    clipId: W.recorder ? id + "v" : null, from: "Commander", module: "Safety watch", t: Date.now(), id, fromId: "watch",
  };
  try { new BroadcastChannel("nabu-crew").postMessage(msg); } catch {}
  try { localStorage.setItem("nabu.crew.msg", JSON.stringify(msg)); } catch {}
  app()?.logAct(person ? "checkin" : "hazard", `Safety watch · ${LABEL[event]}${roomName ? " in " + roomName : ""} · crew alerted`, "bad");
  W.status.lastAlarm = { event, at: Date.now(), room: roomName }; emit();
  if (msg.clipId) {
    const clip = await recordClip();
    if (clip) {
      await putClip(msg.clipId, clip).catch(() => {});
      try { new BroadcastChannel("nabu-crew").postMessage({ kind: "clip", clipId: msg.clipId, t: Date.now() }); } catch {}
      window.NABU_SYNC?.sendClip?.(msg.clipId, clip).catch?.(() => {});
    }
  }
  return msg;
}

/* the full-screen question, with a beep, a countdown, and one big button */
function ask(title, text, okLabel, done) {
  document.querySelector(".sw-ask")?.remove();
  const el = document.createElement("div"); el.className = "sw-ask"; el.setAttribute("role", "alertdialog"); el.setAttribute("aria-live", "assertive");
  el.innerHTML = `<div class="sw-card"><div class="sw-ring"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" class="tr"/><circle cx="22" cy="22" r="19" class="pr"/></svg><b></b></div>
    <h2>${title}</h2><p>${text}</p><button class="primary sw-ok">${okLabel}</button></div>`;
  document.body.append(el);
  let left = ASK_MS / 1000, ctx = null; const beep = () => { try { ctx ||= new AudioContext(); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.25); } catch {} };
  const paint = () => { el.querySelector("b").textContent = left; el.querySelector(".pr").style.strokeDashoffset = 119.4 * (1 - left / (ASK_MS / 1000)); };
  paint(); beep();
  const timer = setInterval(() => { left--; paint(); beep(); if (left <= 0) finish(false); }, 1000);
  const finish = (answered) => { clearInterval(timer); removeEventListener("keydown", key, true); el.remove(); try { ctx && ctx.close(); } catch {} done(answered); };
  const key = (e) => { e.preventDefault(); finish(true); };
  el.addEventListener("pointerdown", () => finish(true)); addEventListener("keydown", key, true);
}

/* demo: run the real emergency path without a real event */
export function simulate(event) {
  if (event === "faint" || event === "fall") return personAlarm(event, ["simulated for the demo", "fast drop", "lying", "still 6 s"], 0.85);
  return hazard(event, ["simulated for the demo"]);
}
export const status = () => ({ ...W.status, running: W.running, rooms: rooms() });
export const onStatus = (f) => { W.listeners.add(f); return () => W.listeners.delete(f); };
export const wasOn = () => load(ON_KEY, false);
window.NABU_SAFETY = { start, stop, status, onStatus, teachRoom, forgetRoom, rooms, roomNow, simulate, enableMotion, wasOn };
