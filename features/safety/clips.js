/* Emergency clips on this device (IndexedDB "nabu-clips"). Used by the safety watch (it saves the clip it records) and
   by the psychologist's console (it plays it). Clips are deleted after 24 hours, like the emergency stills. */
const DB = "nabu-clips", STORE = "clips", KEEP = 24 * 3600 * 1000;
function open() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE), r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); });
}
export const putClip = (id, blob) => tx("readwrite", (s) => s.put({ blob, at: Date.now() }, id));
export async function getClip(id) { const v = await tx("readonly", (s) => s.get(id)); return v && Date.now() - v.at < KEEP ? v.blob : null; }
export async function sweep() {
  const db = await open();
  return new Promise((ok) => { const t = db.transaction(STORE, "readwrite"), s = t.objectStore(STORE); s.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return; if (Date.now() - c.value.at > KEEP) c.delete(); c.continue(); }; t.oncomplete = ok; });
}
