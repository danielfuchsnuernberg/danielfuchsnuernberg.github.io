// The saved names and the unfinished record. No screen code here.
(function (root) {
  'use strict';
  const LISTS = ['client', 'aircraft', 'pilot', 'place', 'supplier'];
  // longer than any box holds, so a name is never shortened without the PDF saying so
  const text = (v, max = 120) => (typeof v === 'string' ? v : '').slice(0, max);
  // text, and a day that exists
  const isDate = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  const usable = name => !!name && !name.startsWith('__');
  const leg = l => ({ from: text(l.from), to: text(l.to), on: text(l.on, 4), off: text(l.off, 4), nsd: l.nsd === true, pob: text(l.pob, 2), cls: typeof l.cls === 'string' ? text(l.cls, 2) : 'C' });

  function record(d, today) {
    d = d && typeof d === 'object' ? d : {};
    // the first thin version saved one leg directly in the draft
    const legs = Array.isArray(d.legs) && d.legs.length ? d.legs.map(l => leg(l || {})) : [leg(d)];
    const fresh = !text(d.task) && !legs.some(l => l.on || l.off) && d.dateChosen !== true;
    return {
      task: text(d.task, 12), client: text(d.client), aircraft: text(d.aircraft), pilot: text(d.pilot), loc: text(d.loc),
      date: isDate(d.date) && !fresh ? d.date : today, dateChosen: d.dateChosen === true, op: d.op === 'Cargo' ? 'Cargo' : 'Passengers',
      floc: text(d.floc), sup: text(d.sup), legs,
    };
  }

  // Whatever was stored, the result has the full shape.
  function normalize(saved, today) {
    const s = saved && typeof saved === 'object' ? saved : {};
    const state = { v: 1, lists: {}, addr: {}, email: text(s.email, 254), draft: record(s.draft, today) };
    LISTS.forEach(k => {
      const list = s.lists && Array.isArray(s.lists[k]) ? s.lists[k] : [];
      state.lists[k] = [...new Set(list.map(v => text(v)).filter(usable))];
    });
    // the company's own supplier is offered from the start (Danny's brief)
    // only until he has a list of his own: a deleted MAL stays deleted
    if (!(s.lists && Array.isArray(s.lists.supplier))) state.lists.supplier.push('MAL');
    if (s.addr && typeof s.addr === 'object') Object.keys(s.addr).filter(usable).forEach(k => { state.addr[k] = text(s.addr[k], 200); });
    return state;
  }

  // Returns the name as stored, or '' if it cannot be used.
  function addName(state, list, name) {
    const clean = text(String(name).replace(/\s+/g, ' ').trim());
    if (!usable(clean)) return '';
    const found = state.lists[list].find(v => v.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    state.lists[list].push(clean);
    state.lists[list].sort((a, b) => a.localeCompare(b));
    return clean;
  }

  // an address goes with its client, once the record being filled in no longer uses it
  function prune(state) {
    Object.keys(state.addr).forEach(k => {
      if (k !== state.draft.client && !state.lists.client.includes(k)) delete state.addr[k];
    });
  }

  // Off the saved list only: the record being filled in keeps what it says.
  function deleteName(state, list, name) {
    state.lists[list] = state.lists[list].filter(v => v !== name);
    prune(state);
  }

  const usesName = (state, list, name) => {
    const d = state.draft;
    if (list === 'place') return d.loc === name || d.floc === name || d.legs.some(l => l.from === name || l.to === name);
    return d[list === 'supplier' ? 'sup' : list] === name;
  };

  const addressOf = (state, client) => (Object.prototype.hasOwnProperty.call(state.addr, client) ? state.addr[client] : '');

  const MAX_LEGS = 13; // the form has 13 rows

  // A new leg starts where the last one ended. False when the form is full.
  function addLeg(state) {
    const legs = state.draft.legs;
    if (legs.length >= MAX_LEGS) return false;
    legs.push(leg({ from: legs[legs.length - 1].to }));
    return true;
  }

  // the record always keeps one leg
  function removeLeg(state, i) {
    if (state.draft.legs.length > 1) state.draft.legs.splice(i, 1);
  }

  // Task number and legs are cleared; client, aircraft, pilot and places stay.
  function newRecord(state, today) {
    state.draft = Object.assign(state.draft, { task: '', date: today, dateChosen: false, legs: [leg({})] });
  }

  // The backup file: names, the clients' addresses and the office address. Not the record, not the form.
  function backup(state) {
    const lists = {}, addr = {};
    LISTS.forEach(k => { lists[k] = state.lists[k].slice(); });
    lists.client.forEach(c => { const a = addressOf(state, c); if (a) addr[c] = a; });
    return { app: 'dfr', v: 1, lists, addr, email: state.email };
  }

  // The file's contents, or null when it is not a backup of this page.
  function readBackup(content) {
    let b;
    try { b = JSON.parse(content); } catch (e) { return null; }
    const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
    const strings = v => v.every(x => typeof x === 'string');
    if (!obj(b) || b.app !== 'dfr' || b.v !== 1 || !obj(b.lists) || !obj(b.addr) || typeof b.email !== 'string') return null;
    if (!LISTS.every(k => Array.isArray(b.lists[k]) && strings(b.lists[k])) || !strings(Object.values(b.addr))) return null;
    // far more names than anyone types: reading them would freeze the page
    if (LISTS.some(k => b.lists[k].length > 2000) || Object.keys(b.addr).length > 2000) return null;
    return b;
  }

  // A copy of the state with the file's names added. What is already here is not changed.
  function restore(state, file) {
    const next = JSON.parse(JSON.stringify(state));
    // a device with no names of its own gets exactly the file's: the offered MAL makes way
    const empty = LISTS.every(k => next.lists[k].every(n => k === 'supplier' && n === 'MAL')) && !Object.keys(next.addr).length;
    if (empty) next.lists.supplier = [];
    const added = {};
    LISTS.forEach(k => {
      file.lists[k].forEach(n => addName(next, k, n));
      added[k] = next.lists[k].filter(n => !state.lists[k].includes(n)).length;
    });
    let addresses = 0;
    const differs = { addresses: 0, email: false };
    Object.keys(file.addr).forEach(k => {
      const name = k.replace(/\s+/g, ' ').trim().slice(0, 120).toLowerCase();
      const client = next.lists.client.find(v => v.toLowerCase() === name), a = text(file.addr[k], 200);
      if (!client || !a) return;
      const here = addressOf(next, client);
      if (!here) { next.addr[client] = a; addresses++; } else if (here !== a) differs.addresses++;
    });
    // one address only: a second one could hide past the end of the field
    const mail = file.email.trim(), one = mail.length <= 254 && /^[^\s,;<>]+@[^\s,;<>]+$/.test(mail);
    const email = !next.email && one;
    if (email) next.email = mail;
    else differs.email = one && mail !== next.email;
    if (!one && mail && mail !== next.email) differs.badEmail = true;
    const dropped = state.lists.supplier.filter(n => !next.lists.supplier.includes(n));
    return { state: next, added, addresses, email, dropped, differs };
  }

  const api = { backup, readBackup, restore, normalize, addName, deleteName, usesName, prune, addressOf, newRecord, addLeg, removeLeg };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.State = api;
})(this);
