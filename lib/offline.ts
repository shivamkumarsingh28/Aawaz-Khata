// IndexedDB offline queue
const DB_NAME = "aawaz-khata", STORE = "queue";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB_NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
export async function queueEntry(payload: unknown) {
  const db = await openDb();
  return new Promise<void>((res) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).add({ payload, at: Date.now() }); tx.oncomplete = () => res(); });
}
export async function queuedCount(): Promise<number> {
  try { const db = await openDb(); return new Promise((res) => { const q = db.transaction(STORE).objectStore(STORE).count(); q.onsuccess = () => res(q.result); q.onerror = () => res(0); }); } catch { return 0; }
}
export async function syncQueue(): Promise<number> {
  const db = await openDb();
  const items: any[] = await new Promise((res) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => res([]); });
  let ok = 0;
  for (const item of items) {
    try { const r = await fetch("/api/entries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item.payload) }); if (r.ok) { ok++; await new Promise<void>((res)=>{ const tx=db.transaction(STORE,"readwrite"); tx.objectStore(STORE).delete(item.id); tx.oncomplete=()=>res(); }); } } catch { break; }
  }
  return ok;
}
