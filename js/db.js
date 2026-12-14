(function (global) {
  'use strict';
  const GN = (global.GolfNikki = global.GolfNikki || {});

  const DB_NAME = 'golf-nikki';
  const DB_VERSION = 2;
  const STORE_ENTRIES = 'entries';
  const STORE_SWINGS = 'swings';
  const STORE_KV = 'kv';
  const LS_PREFIX = 'golf-nikki:';

  let dbPromise = null;
  let memoryFallback = false;

  function openDb() {
    if (memoryFallback || !global.indexedDB) {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
            db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_SWINGS)) {
            db.createObjectStore(STORE_SWINGS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_KV)) {
            db.createObjectStore(STORE_KV, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          memoryFallback = true;
          reject(req.error || new Error('IndexedDB open failed'));
        };
      } catch (err) {
        memoryFallback = true;
        reject(err);
      }
    });
    return dbPromise;
  }

  function lsReadEntries() {
    try {
      const raw = global.localStorage.getItem(`${LS_PREFIX}entries`);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map(GN.model.normalizeEntry) : [];
    } catch (_) {
      return [];
    }
  }

  function lsWriteEntries(list) {
    try {
      global.localStorage.setItem(`${LS_PREFIX}entries`, JSON.stringify(list));
    } catch (_) {}
  }

  function normSwing(s) {
    return (GN.swing && GN.swing.normalizeSwing) ? GN.swing.normalizeSwing(s) : s;
  }

  function sortSwings(list) {
    return (GN.swing && GN.swing.sortSwingsDesc) ? GN.swing.sortSwingsDesc(list) : list;
  }

  function lsReadSwings() {
    try {
      const raw = global.localStorage.getItem(`${LS_PREFIX}swings`);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map(normSwing) : [];
    } catch (_) {
      return [];
    }
  }

  function lsWriteSwings(list) {
    try {
      global.localStorage.setItem(`${LS_PREFIX}swings`, JSON.stringify(list));
    } catch (_) {}
  }

  async function getAllSwings() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SWINGS, 'readonly');
        const req = tx.objectStore(STORE_SWINGS).getAll();
        req.onsuccess = () => {
          const items = Array.isArray(req.result) ? req.result.map(normSwing) : [];
          resolve(sortSwings(items));
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return sortSwings(lsReadSwings());
    }
  }

  async function saveSwing(swing) {
    const clean = normSwing(Object.assign({}, swing, { updatedAt: new Date().toISOString() }));
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SWINGS, 'readwrite');
        tx.objectStore(STORE_SWINGS).put(clean);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      const list = lsReadSwings().filter((x) => x.id !== clean.id);
      list.push(clean);
      lsWriteSwings(list);
    }
    return clean;
  }

  async function saveManySwings(swings) {
    const normalized = (Array.isArray(swings) ? swings : []).map(normSwing);
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SWINGS, 'readwrite');
        const store = tx.objectStore(STORE_SWINGS);
        for (const item of normalized) store.put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      const map = new Map(lsReadSwings().map((x) => [x.id, x]));
      for (const item of normalized) map.set(item.id, item);
      lsWriteSwings(Array.from(map.values()));
    }
    return normalized;
  }

  async function deleteSwing(id) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SWINGS, 'readwrite');
        tx.objectStore(STORE_SWINGS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      lsWriteSwings(lsReadSwings().filter((x) => x.id !== id));
    }
  }

  async function clearSampleSwings() {
    const all = await getAllSwings();
    const targets = all.filter((s) => s.isSample);
    for (const t of targets) {
      await deleteSwing(t.id);
    }
    return targets.length;
  }

  async function requestPersistence() {
    try {
      if (global.navigator && global.navigator.storage && global.navigator.storage.persist) {
        return await global.navigator.storage.persist();
      }
    } catch (_) {}
    return false;
  }

  async function getAllEntries() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, 'readonly');
        const store = tx.objectStore(STORE_ENTRIES);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = Array.isArray(req.result) ? req.result.map(GN.model.normalizeEntry) : [];
          resolve(GN.model.sortEntriesDesc(items));
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return GN.model.sortEntriesDesc(lsReadEntries());
    }
  }

  async function saveEntry(entry) {
    const clean = GN.model.normalizeEntry(Object.assign({}, entry, { updatedAt: new Date().toISOString() }));
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, 'readwrite');
        tx.objectStore(STORE_ENTRIES).put(clean);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      const list = lsReadEntries().filter((x) => x.id !== clean.id);
      list.push(clean);
      lsWriteEntries(list);
    }
    return clean;
  }

  async function saveManyEntries(entries) {
    const normalized = (Array.isArray(entries) ? entries : []).map(GN.model.normalizeEntry);
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, 'readwrite');
        const store = tx.objectStore(STORE_ENTRIES);
        for (const item of normalized) store.put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      const map = new Map(lsReadEntries().map((x) => [x.id, x]));
      for (const item of normalized) map.set(item.id, item);
      lsWriteEntries(Array.from(map.values()));
    }
    return normalized;
  }

  async function deleteEntry(id) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_ENTRIES, 'readwrite');
        tx.objectStore(STORE_ENTRIES).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      lsWriteEntries(lsReadEntries().filter((x) => x.id !== id));
    }
  }

  async function clearSampleEntries() {
    const all = await getAllEntries();
    const targets = all.filter((e) => e.isSample);
    for (const t of targets) {
      await deleteEntry(t.id);
    }
    return targets.length;
  }

  async function getKv(key, fallback) {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_KV, 'readonly');
        const req = tx.objectStore(STORE_KV).get(key);
        req.onsuccess = () => {
          resolve(req.result ? req.result.value : fallback);
        };
        req.onerror = () => resolve(fallback);
      });
    } catch (_) {
      try {
        const raw = global.localStorage.getItem(`${LS_PREFIX}kv:${key}`);
        return raw !== null ? JSON.parse(raw) : fallback;
      } catch (__) {
        return fallback;
      }
    }
  }

  async function setKv(key, value) {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_KV, 'readwrite');
        tx.objectStore(STORE_KV).put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      try {
        global.localStorage.setItem(`${LS_PREFIX}kv:${key}`, JSON.stringify(value));
      } catch (__) {}
    }
    return value;
  }

  GN.db = {
    DB_NAME,
    requestPersistence,
    getAllEntries,
    saveEntry,
    saveManyEntries,
    deleteEntry,
    clearSampleEntries,
    getAllSwings,
    saveSwing,
    saveManySwings,
    deleteSwing,
    clearSampleSwings,
    getKv,
    setKv
  };
})(window);
