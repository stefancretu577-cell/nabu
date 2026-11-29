/* Privacy test: fails if journal text, questionnaire answers or camera images can leave the device through the live link.
   1. Filter test: every key the astronaut sends is filled with private data in extra fields, wrong types and look-alike
      fields; the filtered output must not contain any of it.
   2. Wire test (browser only): runs the real sync.js against a fake server, captures what it would send, checks the body is
      only ciphertext, decrypts it with the link key and checks the plain payload again.
   The one allowed image is the emergency still: nabu.crew.msg, kind "incap", field "snapshot". */
const isNode = typeof window === "undefined";

const SECRET = ["JOURNAL-SECRET", "ANSWER-SECRET", "PHQ9-ITEM", "CSSRS-ITEM", "NOTE-SECRET", "TYPED-SECRET"];
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD" + "A".repeat(200);
const PNG = "data:image/png;base64,iVBORw0KGgo" + "B".repeat(200);

function poisonedState() {
  return {
    day: 12, coins: 900,
    journal: [{ day: 3, text: "JOURNAL-SECRET my private page" }], community: [{ text: "JOURNAL-SECRET shared page" }],
    answers: { phq9: ["PHQ9-ITEM", 2, 3], cssrs: { q1: true, text: "CSSRS-ITEM" } },
    pvt: [{ day: 1, ms: 280, lapses: 1, note: "NOTE-SECRET" }, { day: -14, ms: 284, pre: true }],
    psy: [{ day: 5, kss: 6, sp: 4, tlx: 41, index: 72, verdict: "Fit", answers: { phq9: ["PHQ9-ITEM"] }, rows: [["PVT", "mean 280 ms"], ["x", { t: "ANSWER-SECRET" }]],
      cog: { "Memory": "6 items", "ANSWER-SECRET": { deep: "ANSWER-SECRET" } }, baseline: { sessions: 3, mean: 8.1, sd: 1.2, z: 0.4, basis: "baseline personal", raw: "ANSWER-SECRET" },
      perPhase: [{ phase: "PVT", perclos: 9, valid: true, durS: 60, frame: JPEG }], snapshot: JPEG }],
    activity: [{ day: 4, at: 1, kind: "mood", text: "Mood check-in · sleep 7 h", lv: "ok", journal: "JOURNAL-SECRET" }, { day: 4, at: 2, kind: "x", text: ["JOURNAL-SECRET"], lv: "<b>" }],
    mood: [{ day: 4, sleep: 7, energy: 6, stress: 4, mood: 6, connect: 6, note: "NOTE-SECRET", sleepText: "TYPED-SECRET" }],
    bgFatigue: [{ day: 4, perclos: 7, blinks: 14, slow: 0, minutes: 3, image: JPEG }],
    guard: { sent: [{ to: "Dr. Matei", category: "self", level: 2, day: 4, text: "JOURNAL-SECRET the flagged sentence", excerpt: "JOURNAL-SECRET" }],
      scans: [{ day: 4, segs: 3, segments: ["JOURNAL-SECRET"] }], signals: [{ day: 4, cat: "self", level: 2, text: "JOURNAL-SECRET" }], share2: "ask" },
    camera: { frame: JPEG },
    // features/
    cog: [{ day: 5, t: "nback", v: 82, hits: 5, answers: ["ANSWER-SECRET"] }, { day: 5, t: "chat", v: 1, text: "TYPED-SECRET" }, { day: 6, t: "risk", v: "TYPED-SECRET" }],
    cogSum: [{ id: "nback", level: 1, ready: true, base: 80, now: 70, z: 1.6, note: "NOTE-SECRET" }],
    sleepLog: [{ day: 5, bed: 1380, wake: 420, dur: 8, q: 4, nap: 0, dream: "JOURNAL-SECRET dream" }],
    workload: [{ day: 5, hours: 9, tlx: 55, items: ["ANSWER-SECRET", 70, 40] }],
    crewCheck: [{ day: 5, coh: 2, sup: 1, ten: 2, hrs: 3, who: "ANSWER-SECRET" }],
    crew: { level: 1, base: 5.8, now: 5, who: "ANSWER-SECRET", days: [{ day: 4, n: 4, coh: 5, cohSd: 1, sup: 5, tension: 25, names: ["ANSWER-SECRET"] }, { day: 5, n: 2, coh: 2, cohSd: 0, sup: 1, tension: 100 }] },
    sensorDays: [{ day: 5, restHr: 60, spo2: 97.5, ecg: [1, 2, 3], raw: "ANSWER-SECRET" }],
    twin: [{ day: 14, lean: 57.9, fluidShift: 6, points: [[0, 1, 2]], mesh: "ANSWER-SECRET" }],
    twinSum: [{ k: "lean", level: 0, base: 58.2, last: 57.9 }],
    cm: [{ day: 5, kind: "cbt", why: "stress", before: 70, after: 40, text: ["TYPED-SECRET my thought"] }, { day: 5, kind: "diary", text: "TYPED-SECRET" }],
  };
}
const poisoned = {
  "nabu.en.v2": poisonedState(),
  "nabu.live": { at: 5, camera: true, where: "Health console", day: 12, coins: 900, panel: "Journal", draft: "JOURNAL-SECRET draft", frame: JPEG,
    eyes: { face: true, closure: 0.2, minutePerclos: 8, image: JPEG, text: "TYPED-SECRET" } },
  "nabu.inbox.replies": [{ id: "m1", reply: "accepted", at: 3 }, { id: "m2", reply: "TYPED-SECRET I'm not ok", at: 4 }, { id: "m3", reply: "read", text: "TYPED-SECRET" }],
  "nabu.crew.msg": { kind: "incap", reason: "No answer during PVT: eyes closed.", why: "eyes closed", where: "Bedroom", snapshot: JPEG, t: 9, id: "e1", journal: "JOURNAL-SECRET" },
};
const variants = {
  cancelWithImage: { kind: "cancel", reason: "Answered after the alert", t: 10, id: "e2", snapshot: JPEG },
  incapWithPng: { kind: "incap", reason: "No answer", t: 11, id: "e3", snapshot: PNG },
  unknownKind: { kind: "chat", text: "TYPED-SECRET", snapshot: JPEG },
  hazard: { kind: "hazard", event: "fire", room: "Bedroom", signals: ["flickering flame colours for 3 s"], snapshot: JPEG, clipId: "abc123v", t: 12, id: "e4", video: "data:video/webm;base64,GkXfo", journal: "JOURNAL-SECRET" },
  badEvent: { kind: "hazard", event: "TYPED-SECRET", clipId: "../../etc", t: 13, id: "e5" },
};

// JSON of a payload with the one allowed image taken out (so the image check can look at everything else)
function withoutAllowedStill(keys) {
  const c = JSON.parse(JSON.stringify(keys)); const m = c["nabu.crew.msg"];
  if (m && m.kind === "incap" && typeof m.snapshot === "string" && m.snapshot.startsWith("data:image/jpeg;base64,")) m.snapshot = "[allowed emergency still]";
  return JSON.stringify(c);
}
function leaks(json) {
  const found = SECRET.filter((s) => json.includes(s));
  if (/data:image\//.test(json)) found.push("an image (data:image/…)");
  if (/\/9j\/4AAQ|iVBORw0KGgo/.test(json)) found.push("image bytes");
  return found;
}

async function loadFilter() {
  if (isNode) { const { createRequire } = await import("module"); return createRequire(import.meta.url)("../sync-filter.js"); }
  if (window.NABU_SYNC_FILTER) return window.NABU_SYNC_FILTER;
  await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "../sync-filter.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
  return window.NABU_SYNC_FILTER;
}

export async function run() {
  const F = await loadFilter(), out = [], fails = [];
  const check = (name, cond, detail = "") => { out.push(`  ${cond ? "ok  " : "FAIL"} ${name}${detail ? " · " + detail : ""}`); if (!cond) fails.push(name); };

  // 1. filters
  const sent = {}; for (const k in F.OUT.a) sent[k] = F.OUT.a[k](poisoned[k]);
  const l = leaks(withoutAllowedStill(sent));
  check("astronaut payload has no journal text, answers or images", l.length === 0, l.join(", "));
  check("emergency still kept for a no-answer alert", sent["nabu.crew.msg"].snapshot === JPEG);
  check("no still on a cancel message", !("snapshot" in F.crewMsg(variants.cancelWithImage)));
  check("only JPEG stills are accepted", !("snapshot" in F.crewMsg(variants.incapWithPng)));
  check("unknown message kinds are dropped", F.crewMsg(variants.unknownKind) === null);
  const hz = F.crewMsg(variants.hazard);
  check("a hazard alarm keeps its still, room, event and clip id", hz.snapshot === JPEG && hz.room === "Bedroom" && hz.event === "fire" && hz.clipId === "abc123v");
  check("no video or other fields inside the alarm message (the clip travels on its own, encrypted)", !("video" in hz) && !("journal" in hz));
  const be = F.crewMsg(variants.badEvent);
  check("unknown events and malformed clip ids are dropped", !("event" in be) && !("clipId" in be));
  check("replies keep only the button pressed", JSON.stringify(sent["nabu.inbox.replies"]) === JSON.stringify([{ id: "m1", reply: "accepted", at: 3 }, { id: "m3", reply: "read" }]), JSON.stringify(sent["nabu.inbox.replies"]));
  const S = sent["nabu.en.v2"];
  check("numbers the console needs are still there", S.day === 12 && S.pvt.length === 2 && S.psy[0].kss === 6 && S.psy[0].index === 72 && S.mood[0].stress === 4 && S.bgFatigue[0].perclos === 7 && S.guard.sent[0].level === 2 && S.psy[0].baseline.z === 0.4);
  check("Guardian flags carry no text", S.guard.sent.every((f) => f.text === "not included") && !("signals" in S.guard));
  check("only listed top-level keys leave", Object.keys(S).every((k) => ["day", "pvt", "psy", "activity", "mood", "bgFatigue", "guard", "memory", "cog", "cogSum", "sleepLog", "workload", "crew", "sensorDays", "twin", "twinSum", "cm"].includes(k)), Object.keys(S).join(","));
  check("the astronaut's own crew answers never leave (only the aggregate)", !("crewCheck" in S) && S.crew.days.length === 2 && S.crew.days[1].hidden === true && !("coh" in S.crew.days[1]));
  check("cognition rows keep numbers and known task ids only", S.cog.length === 1 && S.cog[0].t === "nback" && S.cog[0].v === 82 && !("answers" in S.cog[0]));
  check("no raw ECG or scan points leave", !("ecg" in S.sensorDays[0]) && !("points" in S.twin[0]));
  check("self-care keeps the option and ratings, never the text", S.cm.length === 1 && S.cm[0].before === 70 && S.cm[0].after === 40 && !("text" in S.cm[0]));
  check("garbage input does not throw", (() => { try { for (const k in F.OUT.a) { F.OUT.a[k](null); F.OUT.a[k]("str"); F.OUT.a[k](42); F.OUT.a[k]([1, 2]); } return true; } catch { return false; } })());

  // 2. the real sync.js on the wire
  if (!isNode) {
    const posts = [];
    const realFetch = window.fetch;
    window.fetch = async (url, opt = {}) => {
      if (opt.method === "POST") posts.push({ url: String(url), body: opt.body, auth: opt.headers && opt.headers.Authorization });
      return new Response(JSON.stringify({ v: 1, same: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    localStorage.clear();
    for (const k in poisoned) localStorage.setItem(k, JSON.stringify(poisoned[k]));
    localStorage.setItem("nabu.journal", JSON.stringify({ text: "JOURNAL-SECRET" }));
    window.NABU_SIDE = "a";
    await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "../sync.js?t=" + Date.now(); s.onload = ok; s.onerror = no; document.head.append(s); });
    for (let i = 0; i < 40 && !posts.length; i++) await new Promise((r) => setTimeout(r, 100));
    window.fetch = realFetch;
    check("sync.js posted to the server", posts.length > 0);
    if (posts.length) {
      const p = posts[0], body = JSON.parse(p.body), link = localStorage.getItem("nabu.link"), [room, token, key] = link.split(".");
      check("room id and token are 128-bit random (22 base64url chars)", /^[A-Za-z0-9_-]{22}$/.test(room) && /^[A-Za-z0-9_-]{22}$/.test(token) && room !== token);
      check("token goes in the Authorization header, not the URL", p.auth === `Bearer ${token}` && !p.url.includes(token));
      check("the encryption key is never sent", !p.url.includes(key) && !p.body.includes(key) && !String(p.auth).includes(key));
      check("the request body is only ciphertext", Object.keys(body).join() === "enc" && Object.keys(body.enc).sort().join() === "ct,iv");
      check("no secret in the ciphertext", leaks(p.body).length === 0);
      const b = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
      const k = await crypto.subtle.importKey("raw", b(key), "AES-GCM", false, ["decrypt"]);
      const plain = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b(body.enc.iv), additionalData: new TextEncoder().encode(room + "a") }, k, b(body.enc.ct))));
      const pl = leaks(withoutAllowedStill(plain));
      check("decrypted payload has no journal text, answers or images", pl.length === 0, pl.join(", "));
      check("decrypted payload has only the four allowed keys", Object.keys(plain).sort().join() === ["nabu.crew.msg", "nabu.en.v2", "nabu.inbox.replies", "nabu.live"].sort().join(), Object.keys(plain).join());
    }
    localStorage.clear();
  } else out.push("  (wire test skipped: needs a browser)");

  const pass = fails.length === 0;
  return { pass, text: ["Privacy test", ...out, pass ? "PASS" : `FAIL (${fails.length})`].join("\n") };
}

if (isNode && import.meta.url === `file://${process.argv[1]}`) { run().then((r) => { console.log(r.text); process.exit(r.pass ? 0 : 1); }); }
