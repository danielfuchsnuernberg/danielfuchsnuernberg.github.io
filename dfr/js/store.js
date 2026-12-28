// The empty company form stays on this device (IndexedDB); the unfinished record in localStorage.
(function () {
  'use strict';
  const KEY = 'dfr.v1';
  const open = () => new Promise((ok, fail) => {
    const q = indexedDB.open('dfr', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('files');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => fail(q.error);
  });
  async function files(mode, fn) {
    const db = await open();
    return new Promise((ok, fail) => {
      const t = db.transaction('files', mode), q = fn(t.objectStore('files'));
      t.oncomplete = () => { db.close(); ok(q.result); };
      t.onerror = t.onabort = () => { db.close(); fail(t.error); };
    });
  }
  window.Store = {
    load() {
      try { const s = JSON.parse(localStorage.getItem(KEY)); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; }
    },
    save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; } },
    // the backup file's text, from what is saved on this device
    exportBackup: () => JSON.stringify(window.State.backup(window.State.normalize(window.Store.load(), '')), null, 1),
    importBackup: text => window.State.readBackup(text), // null: not a backup of this page
    // Delete all data: the names, the record and the form. Only this page's own.
    // False when the form could not be removed, or the names could not.
    async clear() {
      let form = true, names = true;
      try { await window.Store.removeTemplate(); } catch (e) { form = false; }
      try {
        try { localStorage.setItem(KEY, '{}'); } catch (e) { /* full: removing still works */ }
        localStorage.removeItem(KEY); // another open tab hears of this and forgets its form too
      } catch (e) { names = false; }
      return { form, names };
    },
    saveTemplate: bytes => files('readwrite', s => s.put(bytes, 'template')),
    removeTemplate: () => files('readwrite', s => s.delete('template')),
    getTemplate: () => files('readonly', s => s.get('template')),
  };
})();
