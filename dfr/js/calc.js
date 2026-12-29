// Times, legs, totals, fuel and warnings. No screen code here (CONTRACTS.md).
(function (root) {
  'use strict';

  // "0012" -> 12, "138" -> 98, anything that is not a clock time -> null
  // one or two digits are a time still being typed, not a time (B20)
  function parseTime(text) {
    const s = String(text == null ? '' : text).trim();
    if (!/^\d{3,4}$/.test(s)) return null;
    const p = s.padStart(4, '0'), h = +p.slice(0, 2), m = +p.slice(2);
    return h < 24 && m < 60 ? h * 60 + m : null;
  }

  const clock = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');

  // Hours are kept in whole hundredths. The total is the sum of the printed legs, then rounded to the
  // nearest 0.05 h, which is what is charged; the fuel follows it (Danny, 29 Dec 2026).
  function compute(record) {
    const legs = record && Array.isArray(record.legs) ? record.legs.map(l => l || {}) : [];
    const times = [], warnings = [];
    let total = 0, chain = null, broken = false, prevOff = null; // chain: minutes since the first ON
    let overlapped = []; // legs of this chain that start before the one above ended
    legs.forEach((leg, i) => {
      const n = i + 1, on = parseTime(leg.on), off = parseTime(leg.off);
      const warn = text => warnings.push({ leg: n, text });
      let time = '', gap = 0, length = 0;
      if (prevOff !== null && on !== null) {
        gap = (on - prevOff + 1440) % 1440;
        if (gap > 1080) { warn('Starts before the leg above it ended.'); gap -= 1440; overlapped.push(n); }
        // Legs typed in the wrong order (B15). Times are UTC, so a short break across 0000 is normal
        // (10:00 in PNG); a break of over 12 h inside one day's record is not.
        else if (gap > 720) warn('Check the order: this leg seems to be earlier than the one above.');
      }
      if (on === null || off === null) {
        warn('Engine ON or OFF is missing or not a real time.');
        broken = true;
      } else {
        length = (off - on + 1440) % 1440;
        if (length === 0) warn('ON and OFF are the same.');
        else if (length > 360) warn('Longer than 6 hours. Please check.');
        prevOff = off;
      }
      chain = chain === null ? length : chain + gap + length;
      if (leg.nsd) {
        time = 'NSD';
        if (i === legs.length - 1) warn('The last leg cannot be NSD: its time would not be counted.');
      } else {
        // overlapping legs can take a chain below zero (B19): no time for it, and it cannot be sent
        if (!broken && chain < 0) warn('Engine times do not fit: the flight time would be below zero. Check ' + (overlapped.length > 1 ? 'legs ' + overlapped.slice(0, -1).join(', ') + ' and ' : 'leg ') + overlapped[overlapped.length - 1] + '.');
        else if (!broken) {
          const hundredths = Math.round(chain * 100 / 60);
          total += hundredths;
          time = (hundredths / 100).toFixed(2);
          // over 6 h across NSD legs (Danny, 26 Dec 2026); one long leg is already said above
          if (i > 0 && legs[i - 1].nsd && chain > 360 && length <= 360) warn('NSD: engine running longer than 6 hours. Please check.');
        }
        chain = null;
        broken = false;
        overlapped = [];
      }
      times.push(time);
    });
    total = Math.round(total / 5) * 5; // whole numbers: there is never a half to decide
    return { times, total: total / 100, fuel: total * 3, warnings };
  }

  // "DFR C0595 PROFICIENT NIUGINI - WASU.pdf": task number, client, where leg 1 flew to (Danny, 29 Dec 2026).
  // Signs a file name cannot hold become spaces; an empty part is left out.
  function fileName(record) {
    const rec = record || {};
    const clean = (v, max) => Array.from(String(v || '').toUpperCase().replace(/[\\/:*?"<>|\p{C}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
    const head = [clean(rec.task, 20), clean(rec.client, 60)].filter(Boolean).join(' ');
    const to = clean(Array.isArray(rec.legs) && rec.legs[0] ? rec.legs[0].to : '', 40);
    return 'DFR ' + ([head, to].filter(Boolean).join(' - ') || 'RECORD') + '.pdf';
  }

  const HEADER = [['task', 'Task number'], ['client', 'Client'], ['aircraft', 'Aircraft'], ['pilot', 'Pilot'], ['loc', 'Location'], ['floc', 'Fuel location'], ['sup', 'Supplier']];

  // Everything worth a word before sending, for Check and Send alike.
  // block: it cannot be sent. advice: sent on a second tap. leftOut: legs not in the total.
  function findings(record, address) {
    const rec = record || {}, result = compute(rec), legs = Array.isArray(rec.legs) ? rec.legs.map(l => l || {}) : [];
    const block = [], advice = [], leftOut = [];
    const missing = HEADER.filter(([k]) => !rec[k]).map(h => h[1]);
    if (rec.client && !String(address || '').trim()) missing.push('Address');
    if (missing.length) advice.push('Empty: ' + missing.join(', ') + '.');
    legs.forEach((leg, i) => {
      const n = 'Leg ' + (i + 1) + ': ';
      result.warnings.filter(w => w.leg === i + 1).forEach(w => {
        if (w.text.startsWith('Engine')) block.push(n + 'engine' + w.text.slice(6));
        else advice.push(n + w.text);
      });
      const empty = [['from', 'From'], ['to', 'To'], ['pob', 'POB'], ['cls', 'Class']].filter(([k]) => !String(leg[k] || '').trim()).map(h => h[1]);
      if (empty.length) advice.push(n + 'empty: ' + empty.join(', ') + '.');
      if (/^0+$/.test(leg.pob || '')) advice.push(n + 'POB is 0.');
    });
    let counted = false; // an NSD leg counts only if a later leg closes it with a time
    for (let i = legs.length - 1; i >= 0; i--) {
      if (result.times[i] !== 'NSD') counted = result.times[i] !== '';
      if (!counted) leftOut.unshift(i + 1);
    }
    if (!result.total && !block.length) advice.push('The total is 0.00 h: no flight time is counted.');
    return { result, block, advice, leftOut };
  }

  const api = { parseTime, clock, compute, findings, fileName };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
