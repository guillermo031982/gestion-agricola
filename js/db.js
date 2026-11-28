// Almacenamiento local (IndexedDB). Extensible: añadir nuevos stores (riegos, tratamientos, cosechas) subiendo DB_VERSION.
const DB_NAME = 'gestion-agricola';
const DB_VERSION = 3; // v2: facturas, v3: especies y variedades
const DB = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('parcels')) db.createObjectStore('parcels', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('plants')) {
          const s = db.createObjectStore('plants', { keyPath: 'id' });
          s.createIndex('parcelId', 'parcelId');
        }
        if (!db.objectStoreNames.contains('photos')) {
          const s = db.createObjectStore('photos', { keyPath: 'id' });
          s.createIndex('plantId', 'plantId');
        }
        if (!db.objectStoreNames.contains('invoices')) {
          const s = db.createObjectStore('invoices', { keyPath: 'id' });
          s.createIndex('parcelId', 'parcelId');
        }
        if (!db.objectStoreNames.contains('species')) db.createObjectStore('species', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('varieties')) {
          const s = db.createObjectStore('varieties', { keyPath: 'id' });
          s.createIndex('speciesId', 'speciesId');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  function p(req) { return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); }
  async function tx(store, mode = 'readonly') { const db = await open(); return db.transaction(store, mode).objectStore(store); }
  return {
    STORES: ['parcels', 'plants', 'photos', 'invoices', 'species', 'varieties', 'settings'],
    async get(store, key) { return p((await tx(store)).get(key)); },
    async all(store) { return p((await tx(store)).getAll()); },
    async put(store, val) { return p((await tx(store, 'readwrite')).put(val)); },
    async del(store, key) { return p((await tx(store, 'readwrite')).delete(key)); },
    async clear(store) { return p((await tx(store, 'readwrite')).clear()); },
    async byIndex(store, index, value) { return p((await tx(store)).index(index).getAll(value)); },
    async getSetting(key, def = null) { const r = await this.get('settings', key); return r ? r.value : def; },
    async setSetting(key, value) { return this.put('settings', { key, value }); },
  };
})();
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
