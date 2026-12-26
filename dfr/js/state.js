// The saved names and the unfinished record. No screen code here.
(function (root) {
  'use strict';
  const LISTS = ['client', 'aircraft', 'pilot', 'place', 'supplier'];
  // longer than any box holds, so a name is never shortened without the PDF saying so
  const text = (v, max = 120) => (typeof v === 'string' ? v : '').slice(0, max);
  const isDate = v => /^\d{4}-\d\d-\d\d$/.test(v);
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
    const state = { v: 1, lists: {}, addr: {}, email: text(s.email, 100), draft: record(s.draft, today) };
    LISTS.forEach(k => {
      const list = s.lists && Array.isArray(s.lists[k]) ? s.lists[k] : [];
      state.lists[k] = [...new Set(list.map(v => text(v)).filter(usable))];
    });
    // the company's own supplier is offered from the start (Danny's brief)
    if (!state.lists.supplier.length) state.lists.supplier.push('MAL');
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

  const api = { normalize, addName, addressOf, newRecord, addLeg, removeLeg };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.State = api;
})(this);
