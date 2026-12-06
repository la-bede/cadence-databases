// cadence-databases — AGPL-3.0-or-later
// IndexedDB persistence. The whole personal database is small enough to be held in
// memory: it is loaded once at start-up and every change is written through.

const DB_NAME = 'cadence-databases';
const DB_VERSION = 2; // 2: composers

export const STORES = {
  meta: 'key',
  tunes: 'tune_id',
  settings: 'setting_id',
  comments: 'comment_id',
  artists: 'artist_id',
  composers: 'composer_id',
  recordings: 'record_id',
  types: 'name',
};

let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
      }
    };
    // another tab still runs the previous version of the site
    req.onblocked = () => alert('cadence-databases : fermez les autres onglets du site pour terminer la mise à jour. / Close the other tabs of this site to finish the update.');
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });

/** Loads every store into Maps keyed by their key path. */
export async function loadAll() {
  const db = await open();
  const tx = db.transaction(Object.keys(STORES), 'readonly');
  const out = {};
  await Promise.all(
    Object.keys(STORES).map(
      (name) =>
        new Promise((resolve, reject) => {
          const r = tx.objectStore(name).getAll();
          r.onsuccess = () => {
            out[name] = new Map(r.result.map((o) => [o[STORES[name]], o]));
            resolve();
          };
          r.onerror = () => reject(r.error);
        }),
    ),
  );
  return out;
}

/**
 * Writes a batch atomically. ops: [{ store, put: obj } | { store, del: key }].
 */
export async function commit(ops) {
  if (!ops.length) return;
  const db = await open();
  const names = [...new Set(ops.map((o) => o.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const op of ops) {
    const st = tx.objectStore(op.store);
    if ('put' in op) st.put(structuredClone(op.put));
    else st.delete(op.del);
  }
  await done(tx);
}

/** Empties every store (used before a full restore). */
export async function clearAll() {
  const db = await open();
  const tx = db.transaction(Object.keys(STORES), 'readwrite');
  for (const name of Object.keys(STORES)) tx.objectStore(name).clear();
  await done(tx);
}
