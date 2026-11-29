/* Tests for api/sync.js (needs Node 18+): node tools/sync-api-test.js
   Calls the function with fake requests, using its in-memory store (no Redis env vars). */
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const handler = require("../api/sync.js");

const id = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
let ipN = 0;
async function call({ method = "GET", room, side = "a", token, body, since, ip }) {
  const req = { method, query: { room, side, ...(since != null ? { since: String(since) } : {}) }, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "x-forwarded-for": ip || `10.0.0.${++ipN % 250}` }, body };
  let status = 200, json = null; const headers = {};
  const res = { setHeader: (k, v) => (headers[k] = v), status(s) { status = s; return this; }, json(j) { json = j; return this; } };
  await handler(req, res); return { status, json, headers };
}
const enc = { iv: "AAAAAAAAAAAAAAAA", ct: "Y2lwaGVydGV4dA" };
const results = []; const check = (name, ok) => results.push(`  ${ok ? "ok  " : "FAIL"} ${name}`);

const room = id(), token = id();
check("short old-style room code is refused", (await call({ room: "K7QXM", token })).status === 400);
check("missing token is refused", (await call({ room })).status === 401);
check("plain (unencrypted) payload is refused", (await call({ method: "POST", room, token, body: { keys: { "nabu.en.v2": { day: 1 } } } })).status === 400);
check("first encrypted write registers the room", (await call({ method: "POST", room, token, body: { enc } })).status === 200);
check("wrong token cannot read", (await call({ room, token: id() })).status === 403);
check("wrong token cannot write", (await call({ method: "POST", room, token: id(), body: { enc } })).status === 403);
const g = await call({ room, token, side: "a", since: 0 });
check("right token reads back the ciphertext only", g.status === 200 && g.json.enc && g.json.enc.ct === enc.ct && !("keys" in g.json));
check("since= current version answers same", (await call({ room, token, since: g.json.v })).json.same === true);
check("too large payload is refused", (await call({ method: "POST", room, token, body: { enc: { iv: enc.iv, ct: "x".repeat(400001) } } })).status === 413);
// rate limit: one IP, many requests
const r2 = id(), t2 = id(); let limited = false;
for (let i = 0; i < 320 && !limited; i++) limited = (await call({ room: r2, token: t2, ip: "9.9.9.9" })).status === 429;
check("one client is rate limited after 300 requests a minute", limited);
// expiry: age the room past 30 days
const mem = globalThis.__nabuRooms, meta = mem.get(`nabu:${room}:meta`); meta.val.created -= 31 * 24 * 3600 * 1000;
check("a room older than 30 days is gone", (await call({ room, token })).status === 410);

const pass = results.every((l) => l.includes("ok  "));
console.log(["Sync API test", ...results, pass ? "PASS" : "FAIL"].join("\n"));
process.exit(pass ? 0 : 1);
