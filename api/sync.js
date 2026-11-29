// Live link between the astronaut's Nabu and the psychologist's console, across devices.
// A room is a 128-bit random id. Each side ("a" astronaut, "d" doctor) posts its keys; the other side polls them.
//
// Security model (see PRIVACY.md):
// - room id: 128 random bits, never typed by hand (it travels inside the share link)
// - token: a second 128-bit secret per room, sent as "Authorization: Bearer …". The first write to a new room
//   registers it (only a SHA-256 hash of it is stored); every later read or write must present the same token.
// - payload: encrypted in the browser with AES-GCM. The key is in the link's #fragment, which browsers never send to
//   a server, so this function stores and returns ciphertext it cannot read.
// - rate limits per client IP and per room; rooms expire after 7 days without a write, and 30 days after creation.
//
// Storage: Upstash Redis when its env vars exist (set up from the Vercel Marketplace), otherwise this function's memory,
// which is enough for a demo because one warm instance serves the requests.
const crypto = require("crypto");

const IDLE_TTL = 60 * 60 * 24 * 7;       // seconds a room lives after its last write
const MAX_AGE = 1000 * 60 * 60 * 24 * 30; // ms a room may exist at all
const LIMIT_IP = 300, LIMIT_ROOM = 400;   // requests per minute (two tabs polling every 1.5 s use about 80)
const MAX_BODY = 400000;
const MAX_CLIP = 1400000, CLIP_TTL = 60 * 60 * 24;   // an emergency clip: ~16 s at low resolution, encrypted, kept 24 h
const ID = /^[A-Za-z0-9_-]{22}$/;         // 16 bytes in base64url

const mem = (globalThis.__nabuRooms ||= new Map());
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const useRedis = !!(URL_ && TOKEN);

async function redis(cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error("redis " + r.status);
  return (await r.json()).result;
}
function memSweep() { if (mem.size > 2000) for (const [k, e] of mem) if (e.exp < Date.now()) mem.delete(k); }
async function load(key) {
  if (useRedis) { const v = await redis(["GET", key]); return v ? JSON.parse(v) : null; }
  const e = mem.get(key); return e && e.exp > Date.now() ? e.val : null;
}
async function store(key, val, ttl = IDLE_TTL) {
  if (useRedis) return redis(["SET", key, JSON.stringify(val), "EX", ttl]);
  mem.set(key, { val, exp: Date.now() + ttl * 1000 }); memSweep();
}
// fixed one-minute window counter; true when the caller is over the limit
async function over(key, limit) {
  const k = `nabu:rl:${key}:${Math.floor(Date.now() / 60000)}`;
  if (useRedis) { const n = await redis(["INCR", k]); if (n === 1) await redis(["EXPIRE", k, 70]); return n > limit; }
  const e = mem.get(k); const n = (e && e.exp > Date.now() ? e.val : 0) + 1; mem.set(k, { val: n, exp: Date.now() + 70000 }); memSweep();
  return n > limit;
}
const sha = (s) => crypto.createHash("sha256").update(s).digest();
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const room = String(req.query.room || ""), side = req.query.side === "d" ? "d" : req.query.side === "a" ? "a" : "";
  const auth = String(req.headers.authorization || ""), token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!ID.test(room) || !side) return res.status(400).json({ error: "room and side are required" });
  if (!ID.test(token)) return res.status(401).json({ error: "missing token" });
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  try {
    if (await over("ip:" + ip, LIMIT_IP) || await over("room:" + room, LIMIT_ROOM)) {
      res.setHeader("Retry-After", "30"); return res.status(429).json({ error: "slow down" });
    }
    const metaKey = `nabu:${room}:meta`, key = `nabu:${room}:${side}`;
    let meta = await load(metaKey);
    if (meta && Date.now() - meta.created > MAX_AGE) return res.status(410).json({ error: "room expired" });
    if (meta && !same(Buffer.from(meta.th, "hex"), sha(token))) return res.status(403).json({ error: "wrong token" });

    // emergency clips: one encrypted video per alarm, posted by the astronaut's side, read by the console, kept 24 h
    const clip = String(req.query.clip || "");
    if (clip) {
      if (!/^[A-Za-z0-9]{6,40}$/.test(clip)) return res.status(400).json({ error: "bad clip id" });
      const ck = `nabu:${room}:clip:${clip}`;
      if (req.method === "POST") {
        if (side !== "a") return res.status(403).json({ error: "only the astronaut side sends clips" });
        const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
        const enc = body.enc;
        if (!enc || typeof enc.iv !== "string" || typeof enc.ct !== "string" || enc.iv.length > 32) return res.status(400).json({ error: "encrypted clip required" });
        if (enc.ct.length > MAX_CLIP) return res.status(413).json({ error: "clip too large" });
        if (!meta) { meta = { th: sha(token).toString("hex"), created: Date.now() }; await store(metaKey, meta); }
        await store(ck, { at: Date.now(), type: String(body.type || "video/webm").slice(0, 40), enc: { iv: enc.iv, ct: enc.ct } }, CLIP_TTL);
        return res.status(200).json({ ok: true });
      }
      const c = await load(ck);
      return c ? res.status(200).json(c) : res.status(404).json({ error: "no clip" });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const enc = body.enc;
      if (!enc || typeof enc.iv !== "string" || typeof enc.ct !== "string" || enc.iv.length > 32) return res.status(400).json({ error: "encrypted payload required" });
      if (enc.ct.length > MAX_BODY) return res.status(413).json({ error: "too large" });
      if (!meta) meta = { th: sha(token).toString("hex"), created: Date.now() };    // first write registers the room
      await store(metaKey, meta);
      const prev = await load(key);
      const v = (prev ? prev.v : 0) + 1;
      await store(key, { v, at: Date.now(), enc: { iv: enc.iv, ct: enc.ct } });
      return res.status(200).json({ v });
    }
    if (!meta) return res.status(200).json({ v: 0, same: true });
    const since = Number(req.query.since || 0);
    const cur = await load(key);
    if (!cur || cur.v <= since) return res.status(200).json({ v: cur ? cur.v : 0, same: true });
    return res.status(200).json(cur);
  } catch (e) {
    return res.status(500).json({ error: "server error" });
  }
};
