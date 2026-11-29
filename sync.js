/* Live link across devices. The astronaut's Nabu and the psychologist's console share a link:
     doctor.html#link=<room>.<token>.<key>
   room  – 128-bit random id the server files the data under
   token – 128-bit secret the server checks on every request (it stores only a hash)
   key   – 256-bit AES-GCM key. It stays in the #fragment, which browsers never send to a server, so the server only
           ever holds ciphertext.
   Each side posts its own keys to /api/sync and polls the other side's. Every key goes through sync-filter.js first,
   which copies only the allowed fields (see PRIVACY.md): never journal text, questionnaire answers or camera images,
   except the one emergency still when the astronaut does not answer "Are you OK?".
   Without the server (e.g. a local python server) it switches itself off and the same-browser link keeps working. */
(function () {
  const SIDE = window.NABU_SIDE === "d" ? "d" : "a", OTHER = SIDE === "a" ? "d" : "a";
  const F = window.NABU_SYNC_FILTER, OUT = F ? F.OUT[SIDE] : {};
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const subtle = window.crypto && crypto.subtle;

  // base64url helpers
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  const rand = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));
  const LINK = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
  // accepts the bare link string, a full URL with #link=…, or anything containing it
  function parseLink(text) {
    const t = String(text || "").trim(), m = t.match(/link=([A-Za-z0-9_.-]+)/), v = m ? m[1] : t;
    const p = v.match(LINK); return p ? { room: p[1], token: p[2], key: p[3], raw: v } : null;
  }

  let link = null;
  const fromHash = parseLink(location.hash);
  if (fromHash) { link = fromHash; try { history.replaceState(null, "", location.pathname + location.search); } catch {} }
  else link = parseLink(localStorage.getItem("nabu.link"));
  if (!link && SIDE === "a" && subtle) link = parseLink(`${rand(16)}.${rand(16)}.${rand(32)}`);
  try { localStorage.removeItem("nabu.room"); if (link) localStorage.setItem("nabu.link", link.raw); } catch {} // old 5-letter codes are not used any more

  let aes = null, aesFor = "";
  async function key() {
    if (aes && aesFor === link.key) return aes;
    aes = await subtle.importKey("raw", unb64u(link.key), "AES-GCM", false, ["encrypt", "decrypt"]); aesFor = link.key; return aes;
  }
  const te = new TextEncoder(), td = new TextDecoder();
  async function seal(obj, side) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(link.room + side) }, await key(), te.encode(JSON.stringify(obj)));
    return { iv: b64u(iv), ct: b64u(new Uint8Array(ct)) };
  }
  async function open(enc, side) {
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64u(enc.iv), additionalData: te.encode(link.room + side) }, await key(), unb64u(enc.ct));
    return JSON.parse(td.decode(pt));
  }

  let on = false, fails = 0, lastSent = "", ver = 0, busy = false, timer = null;
  /* Earth link delay (demo): every change waits in a local queue for the configured light delay before it is sent,
     like a message to Mars. localStorage "nabu.delayMin" = 0 (off, default) or 5–20 minutes. The queue is kept in
     localStorage, so it survives a reload or going offline, and is sent when the link comes back (offline-first). */
  const QKEY = "nabu.sync.queue." + SIDE;
  const delayMs = () => Math.max(0, Math.min(40, +localStorage.getItem("nabu.delayMin") || 0)) * 60000;
  let queue = get(QKEY) || [], lastQueued = queue.length ? queue[queue.length - 1].plain : "";
  const saveQ = () => set(QKEY, queue.slice(-20));
  const bc = (() => { try { return new BroadcastChannel("nabu-link"); } catch { return null; } })();
  const bcCrew = (() => { try { return new BroadcastChannel("nabu-crew"); } catch { return null; } })();
  const api = (q) => `api/sync?room=${encodeURIComponent(link.room)}&${q}`;
  const headers = () => ({ Authorization: `Bearer ${link.token}` });

  function apply(keys) {
    if (SIDE === "d") {
      // the console reads these mirrors whenever they are fresher than anything in this browser
      if (keys["nabu.en.v2"]) set("nabu.sync.en", keys["nabu.en.v2"]);
      if (keys["nabu.inbox.replies"]) set("nabu.sync.replies", keys["nabu.inbox.replies"]);
      if (keys["nabu.live"]) { set("nabu.sync.live", keys["nabu.live"]); bc && bc.postMessage({ type: "hb", hb: keys["nabu.live"] }); }
      const sos = keys["nabu.crew.msg"], seen = get("nabu.sync.sosAt");
      if (sos && sos.t && sos.t !== seen) { set("nabu.sync.sosAt", sos.t); bcCrew && bcCrew.postMessage(sos); }
      bc && bc.postMessage({ type: "act" });
      window.dispatchEvent(new StorageEvent("storage", { key: "nabu.en.v2" }));
    } else if (keys["nabu.inbox"]) {
      // messages from the psychologist: merge by id with anything already here
      const mine = get("nabu.inbox") || [], ids = new Set(mine.map((m) => m.id));
      const add = keys["nabu.inbox"].filter((m) => !ids.has(m.id));
      if (add.length) { set("nabu.inbox", [...mine, ...add].slice(-100)); window.dispatchEvent(new StorageEvent("storage", { key: "nabu.inbox" })); }
    }
  }
  async function tick() {
    if (!link || !subtle || !F || busy || document.hidden && SIDE === "d") return;
    busy = true;
    try {
      const keys = {}; for (const k in OUT) { const v = get(k); if (v != null) { const f = OUT[k](v); if (f != null) keys[k] = f; } }
      const plain = JSON.stringify(keys);
      if (plain !== lastQueued && plain !== lastSent) { queue.push({ due: Date.now() + delayMs(), plain }); lastQueued = plain; saveQ(); }
      // send the newest change that has finished its light delay (older ones are superseded by it)
      let k = -1; for (let i = 0; i < queue.length; i++) if (queue[i].due <= Date.now()) k = i;
      if (k >= 0 && queue[k].plain !== lastSent) {
        const item = queue[k];
        const r = await fetch(api(`side=${SIDE}`), { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ enc: await seal(JSON.parse(item.plain), SIDE) }) });
        if (!r.ok) throw new Error(r.status); lastSent = item.plain; queue = queue.slice(k + 1); saveQ();
      } else if (k >= 0) { queue = queue.slice(k + 1); saveQ(); }
      const r = await fetch(api(`side=${OTHER}&since=${ver}`), { cache: "no-store", headers: headers() });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      if (!j.same && j.enc) { const keys = await open(j.enc, OTHER); ver = j.v; apply(keys); } else if (j.v < ver) ver = 0;
      fails = 0; if (!on) { on = true; window.dispatchEvent(new CustomEvent("nabu:sync", { detail: { room: link.room, on } })); }
    } catch {
      if (++fails >= 4 && !on) { clearInterval(timer); timer = null; }   // no server at all (local python server): stop
      // once linked, keep trying: offline periods are expected, the queue is sent when the link is back
    } finally { busy = false; }
  }
  const start = () => { if (!timer) timer = setInterval(tick, 1500); setTimeout(tick, 300); };
  start();
  window.NABU_SYNC = {
    get on() { return on; },
    // what is waiting for the light delay: { waiting, nextInMs, delayMin }
    get queue() { const now = Date.now(), w = queue.filter((q) => q.due > now); return { waiting: w.length, nextInMs: w.length ? w[w.length - 1].due - now : 0, delayMin: delayMs() / 60000 }; },
    setDelay(min) { try { localStorage.setItem("nabu.delayMin", String(Math.max(0, Math.min(40, +min || 0)))); } catch {} },
    // a short, non-secret label to tell links apart on screen (the first characters of the room id)
    get label() { return link ? link.room.slice(0, 5).toUpperCase() : ""; },
    get room() { return link ? link.room.slice(0, 5).toUpperCase() : ""; },
    // the link to open on the psychologist's device; the key never leaves the #fragment
    get shareUrl() { return link ? new URL(`doctor.html#link=${link.raw}`, location.href).href : ""; },
    // paste a link (or the bare link string); returns false when it is not a valid link
    setLink(text) {
      const p = parseLink(text); if (!p) return false;
      link = p; try { localStorage.setItem("nabu.link", p.raw); } catch {} ver = 0; lastSent = ""; on = false; fails = 0; start(); return true;
    },
  };
  window.NABU_SYNC.setRoom = window.NABU_SYNC.setLink; // older callers

  /* Emergency clips: sent once, separately from the live state (too big to poll), encrypted with the same link key.
     The room id, "clip" and the clip id are bound in as associated data. Kept 24 h by the server. */
  const b64big = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const okId = (id) => /^[A-Za-z0-9]{6,40}$/.test(id);
  window.NABU_SYNC.sendClip = async (id, blob) => {
    if (!link || !subtle || !okId(id) || SIDE !== "a") return false;
    const iv = crypto.getRandomValues(new Uint8Array(12)), data = new Uint8Array(await blob.arrayBuffer());
    const ct = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: te.encode(link.room + "clip" + id) }, await key(), data);
    const r = await fetch(api(`side=a&clip=${id}`), { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify({ enc: { iv: b64u(iv), ct: b64big(new Uint8Array(ct)) }, type: blob.type }) });
    return r.ok;
  };
  window.NABU_SYNC.fetchClip = async (id) => {
    if (!link || !subtle || !okId(id)) return null;
    const r = await fetch(api(`side=a&clip=${id}`), { cache: "no-store", headers: headers() });
    if (!r.ok) return null; const j = await r.json(); if (!j.enc) return null;
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64u(j.enc.iv), additionalData: te.encode(link.room + "clip" + id) }, await key(), unb64u(j.enc.ct));
    return new Blob([pt], { type: /^video\/(webm|mp4)/.test(j.type || "") ? j.type : "video/webm" });
  };
})();
