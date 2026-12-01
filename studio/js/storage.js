// Autosave. IndexedDB in the browser, with an in-memory fallback for private
// windows where storage is blocked.

export function memoryDb() {
  const map = new Map();
  return {
    persistent: false,
    get: async (key) => map.get(key),
    set: async (key, value) => {
      map.set(key, value);
    },
    delete: async (key) => {
      map.delete(key);
    },
    keys: async () => [...map.keys()],
    clear: async () => map.clear(),
  };
}

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export async function openDb(name, indexedDB = globalThis.indexedDB) {
  if (!indexedDB) return memoryDb();
  try {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    const db = await done(request);
    const run = (mode, action) => done(action(db.transaction('kv', mode).objectStore('kv')));
    return {
      persistent: true,
      get: (key) => run('readonly', (s) => s.get(key)),
      set: (key, value) => run('readwrite', (s) => s.put(value, key)),
      delete: (key) => run('readwrite', (s) => s.delete(key)),
      keys: () => run('readonly', (s) => s.getAllKeys()),
      clear: () => run('readwrite', (s) => s.clear()),
    };
  } catch {
    return memoryDb();
  }
}

/**
 * Every site gets its own database: several sites can share one web origin
 * (name.github.io/one, name.github.io/two).
 */
// The database keeps the project's original name so work saved before the rename is still found.
export const dbName = (pathname) => `porchlight:${pathname.replace(/index\.html$/, '')}`;
