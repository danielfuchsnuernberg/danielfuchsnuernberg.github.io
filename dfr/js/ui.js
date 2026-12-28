// Screens: Flight (F1), Legs (F2, F3), Check (F4), Send (F5, F6), Names (F7, F8).
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const state = window.State.normalize(window.Store.load(), today());
  const draft = () => state.draft;
  const PICKS = { client: 'client', aircraft: 'aircraft', pilot: 'pilot', loc: 'place', floc: 'place', sup: 'supplier' };
  const ADD = '__add';
  let template = null, deletions = 0, warned = '', warnedAt = 0, sentAt = -1000, backedAt = -1000, previewRun = 0, previewUrl = '', askedAt = 0, adding = null, confirmed = null;

  // shown over the page on every screen, so it cannot be missed and nothing moves
  function save() { $('saveError').hidden = window.Store.save(state); }

  // the date is shown large over the date field, which lies invisibly on top of it
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function showDate() {
    const [y, m, day] = draft().date.split('-');
    $('day').textContent = Number(day);
    $('month').textContent = MONTHS[m - 1] + ' ' + y;
  }

  function fitTask() {
    const t = $('task');
    t.classList.remove('long', 'longer');
    for (const size of ['long', 'longer']) {
      if (t.scrollWidth <= t.clientWidth) return;
      t.className = t.className.replace(/\blong(er)?\b/, '') + ' ' + size;
    }
  }

  // Tab or typing means a keyboard; a tap or click means not
  const keys = on => document.body.classList.toggle('keys', on);
  document.addEventListener('keydown', e => { if (e.key === 'Tab' || (e.target.id === 'date' && /^(\d|Arrow)/.test(e.key))) keys(true); });
  document.addEventListener('pointerdown', () => keys(false));
  // a held Enter key must not press a button again and again, past a warning not yet read
  document.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.closest('button')) e.preventDefault(); });

  // an empty value reads differently from a filled one
  const mark = () => [...['task', ...Object.keys(PICKS)].map($), ...$('legList').querySelectorAll('select')].forEach(e => e.classList.toggle('empty', !e.value));

  function fill(select, list, value) {
    const values = state.lists[list].slice();
    if (value && !values.includes(value)) values.push(value);
    select.replaceChildren(new Option('Choose', ''), ...values.map(v => new Option(v, v)), new Option('Add new…', ADD));
    select.value = value;
  }

  // "Add new…" in any list: ask for the name, then hand it to set
  function askName(list, set) {
    adding = { list, set };
    $('addName').value = '';
    $('add').showModal();
    // a phone shows its keyboard when the field is tapped, not before (it flashed and left)
    if (document.body.classList.contains('keys')) $('addName').focus();
  }

  // the button is red, except where nothing is taken away
  function ask(title, text, yes, then, safe) {
    $('clear').classList.toggle('danger', !safe);
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('clear').textContent = yes;
    confirmed = then;
    askedAt = performance.now();
    $('confirm').showModal();
  }

  const at = (card, k) => card.querySelector('[data-k=' + k + ']');

  function newCard(i) {
    const card = $('legTpl').content.firstElementChild.cloneNode(true), n = i + 1;
    card.setAttribute('aria-label', 'Leg ' + n);
    card.querySelector('h2').textContent = 'Leg ' + n;
    card.querySelector('.remove').setAttribute('aria-label', 'Remove leg ' + n);
    card.querySelectorAll('label').forEach(l => {
      const field = at(card, l.dataset.for);
      field.id = l.dataset.for + n;
      l.htmlFor = field.id;
    });
    at(card, 'nsd').setAttribute('aria-label', 'No shut down after leg ' + n);
    const leg = () => draft().legs[i];
    ['from', 'to'].forEach(k => at(card, k).addEventListener('change', () => {
      const s = at(card, k);
      if (s.value === ADD) {
        s.value = leg()[k];
        s.blur();
        return askName('place', name => { leg()[k] = name; });
      }
      leg()[k] = s.value;
      save(); notes();
    }));
    ['on', 'off', 'pob', 'cls'].forEach(k => {
      const f = at(card, k);
      f.addEventListener('input', () => {
        if (k !== 'cls') f.value = f.value.replace(/(\d:\d\d):\d*/, '$1').replace(/\D/g, '').slice(0, k === 'pob' ? 2 : 4);
        leg()[k] = f.value;
        save(); notes();
      });
      f.addEventListener('blur', () => notes());
      f.addEventListener('focus', () => notes());
    });
    at(card, 'nsd').addEventListener('click', () => { leg().nsd = !leg().nsd; save(); paint(); });
    card.querySelector('.remove').addEventListener('click', () => ask('Remove leg ' + n + '?', 'Its places, times and numbers are deleted.', 'Remove leg', () => {
      window.State.removeLeg(state, i);
      $('legsFull').textContent = '';
      save(); paint();
    }));
    return card;
  }

  function paintLegs() {
    const box = $('legList'), legs = draft().legs;
    while (box.children.length < legs.length) box.appendChild(newCard(box.children.length));
    while (box.children.length > legs.length) box.lastElementChild.remove();
    legs.forEach((leg, i) => {
      const card = box.children[i];
      ['from', 'to'].forEach(k => fill(at(card, k), 'place', leg[k]));
      ['on', 'off', 'pob', 'cls'].forEach(k => { at(card, k).value = leg[k]; });
      at(card, 'nsd').setAttribute('aria-checked', String(leg.nsd));
      card.querySelector('.remove').style.visibility = legs.length > 1 ? '' : 'hidden';
    });
  }

  // why a leg has no flight time: its own times, or those of an NSD leg it closes
  function missingTime(i) {
    const legs = draft().legs, gap = l => window.Calc.parseTime(l.on) === null || window.Calc.parseTime(l.off) === null;
    if (gap(legs[i])) return legs[i].on || legs[i].off || legs[i].nsd ? 'Check engine on and off.' : '';
    if (!legs[i].nsd) for (let j = i - 1; j >= 0 && legs[j].nsd; j--) if (gap(legs[j])) return 'Check the times on leg ' + (j + 1) + '.';
    return '';
  }

  // the clock time behind the digits; "Not a time" waits until the number is finished
  function legNotes(result) {
    draft().legs.forEach((leg, i) => {
      const card = $('legList').children[i];
      let typing = false;
      ['on', 'off'].forEach(k => {
        const busy = document.activeElement === at(card, k) && leg[k].length < 4, m = window.Calc.parseTime(leg[k]);
        typing = typing || busy;
        const hint = card.querySelector('[data-hint=' + k + ']');
        hint.textContent = m !== null ? window.Calc.clock(m) : leg[k] && !busy ? (/^\d{1,2}$/.test(leg[k]) ? 'Not finished' : 'Not a time') : '';
        hint.classList.toggle('bad', m === null);
      });
      card.querySelector('output').textContent = result.times[i] || '–';
      // missing times are said at the fields themselves
      // NSD on the last leg only means the next one is still to come
      const said = result.warnings.filter(w => w.leg === i + 1 && !w.text.startsWith('Engine ON or OFF')).map(w => (w.text.startsWith('The last leg cannot be NSD') && i < 12 ? 'Now add the next leg.' : w.text));
      // not while this leg's times are being entered, and one reason at a time
      const entering = document.activeElement === at(card, 'on') || document.activeElement === at(card, 'off');
      const why = missingTime(i);
      card.querySelector('.legNote').textContent = typing ? '' : why ? (entering ? '' : why) : said.join(' ');
    });
  }

  // Names: every saved name, with Add and Delete. One list per kind.
  const KINDS = [['client', 'Clients', 'client'], ['aircraft', 'Aircraft', 'aircraft'], ['pilot', 'Pilots', 'pilot'], ['place', 'Places', 'place'], ['supplier', 'Suppliers', 'supplier']];
  function paintNames() {
    $('nameLists').replaceChildren(...KINDS.map(([list, title, one]) => {
      const box = document.createElement('div'), head = el('h2', title), group = document.createElement('div'), add = el('button', 'Add ' + (/^a/.test(one) ? 'an ' : 'a ') + one);
      head.id = 'h-' + list;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-labelledby', head.id);
      group.className = 'group';
      group.append(...state.lists[list].map(name => {
        const row = document.createElement('div'), del = el('button', 'Delete');
        row.className = 'nameRow';
        del.type = 'button';
        del.setAttribute('aria-label', 'Delete ' + name);
        del.addEventListener('click', () => askDelete(list, one, name));
        row.append(el('span', name), del);
        return row;
      }));
      if (!state.lists[list].length) group.append(el('p', 'No ' + title.toLowerCase() + ' yet'));
      add.type = 'button';
      add.className = 'add';
      add.id = 'add-' + list;
      add.addEventListener('click', () => askName(list, () => {}));
      box.append(head, group, add);
      return box;
    }));
  }

  function askDelete(list, one, name) {
    const used = window.State.usesName(state, list, name);
    const kept = used ? ' The record you are filling in keeps it' + (list === 'client' ? ' and its address.' : '.') : '';
    ask('Delete ' + name + '?', 'It leaves your saved ' + (list === 'aircraft' ? 'aircraft' : one + 's') + (list === 'client' && !used ? ', and its address is deleted.' : '.') + kept, 'Delete ' + one, () => {
      window.State.deleteName(state, list, name);
      save(); paint();
      $('add-' + list).focus({ preventScroll: true });
    });
  }

  // the preview is the very PDF that would be sent. Safari can show one as a picture.
  async function paintPreview() {
    const run = ++previewRun, img = $('preview');
    const say = text => { img.hidden = true; $('previewState').textContent = text; $('previewState').hidden = false; };
    img.onload = img.onerror = null;
    img.removeAttribute('src');
    URL.revokeObjectURL(previewUrl);
    if (!template) return say('Load your empty form to see it filled in.');
    say('Making the PDF…');
    if ($('send').hidden) return;
    const rec = draft(), address = window.State.addressOf(state, rec.client);
    let bytes;
    try { bytes = await window.Pdf.make(template, rec, window.Calc.compute(rec), address); }
    catch (e) { if (run === previewRun) say('The preview could not be made. (' + e.name + ')'); return; }
    if (run !== previewRun) return; // the record changed meanwhile
    previewUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    img.onload = () => { img.hidden = false; $('previewState').hidden = true; };
    img.onerror = () => say('This browser cannot show it here (Safari can). You can still make and send it.');
    img.src = previewUrl;
  }

  function paint() {
    const d = draft();
    $('backupState').textContent = ''; // it spoke about the names as they were
    $('deleteState').textContent = '';
    Object.entries(PICKS).forEach(([id, list]) => fill($(id), list, d[id]));
    $('task').value = d.task;
    fitTask();
    $('date').value = d.date;
    showDate();
    $('address').value = window.State.addressOf(state, d.client);
    $('address').readOnly = !d.client;
    $('address').placeholder = d.client ? 'Street or PO box\nTown\nCountry' : 'Choose a client first';
    $('email').value = state.email;
    paintLegs();
    paintNames();
    if (!$('check').hidden) paintCheck();
    paintPreview();
    document.querySelectorAll('[data-op]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.op === d.op)));
    notes();
  }

  // the PDF uses Helvetica, shrunk to 12 pt at the least
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = '12px Helvetica, Arial, sans-serif';

  function notes() {
    const lines = $('address').value.split('\n').filter(l => l.trim());
    $('addressNote').textContent = lines.length > 3 ? 'Only 3 lines print on the form.'
      : lines.some(l => ruler.measureText(l).width > window.Layout.address.w) ? 'A line is too long and will be cut off.' : '';
    const long = [['floc', 'Fuel location', 'floc'], ['sup', 'Supplier', 'sup']].filter(([id, , col]) => {
      const [a, b] = window.Layout.cols[col];
      const w = b - a - 10, width = t => ruler.measureText(t).width;
      return window.Pdf.fuelLines($(id).value, w, width).some(t => width(t) > w);
    }).map(([, label]) => label);
    $('fuelNote').textContent = long.length ? long.join(' and ') + ': too long for the form, it will be cut off.' : '';
    mark();
    // a time still being typed is not counted yet, so no half-typed totals flash by
    const a = document.activeElement, k = a && a.dataset.k, busy = (k === 'on' || k === 'off') && a.value.length < 4;
    const legs = draft().legs.map((l, i) => busy && $('legList').children[i].contains(a) ? Object.assign({}, l, { [k]: '' }) : l);
    const r = window.Calc.compute(Object.assign({}, draft(), { legs }));
    legNotes(r);
    $('sum').textContent = r.times.some(t => t && t !== 'NSD') ? r.total.toFixed(2) + ' h · fuel ' + r.fuel : '–';
  }

  // Check: the numbers as the PDF prints them, and everything worth a word
  const WARN = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 2l6.5 12h-13zM8 6.5v3.5M8 12v.5"/></svg>';
  const OK = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 8.5l3.5 3.5L13 4.5"/></svg>';
  let checked = 0;
  const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
  function finding(text, ok) {
    const li = document.createElement('li');
    li.className = ok ? 'ok' : '';
    li.innerHTML = ok ? OK : WARN; // fixed pictures only; the words go in as text
    li.appendChild(el('span', text));
    return li;
  }
  async function paintCheck() {
    const run = ++checked, rec = draft(), address = window.State.addressOf(state, rec.client);
    const f = window.Calc.findings(rec, address), r = f.result;
    const time = t => { const m = window.Calc.parseTime(t); return m === null ? '–' : window.Calc.clock(m); };
    $('checkHead').textContent = (rec.task || 'No task number') + ' · ' + rec.date.split('-').reverse().join('.') + ' · ' + rec.op;
    $('checkRows').replaceChildren(...rec.legs.flatMap((leg, i) => {
      const name = document.createElement('tr'), nums = document.createElement('tr');
      const th = el('th', 'Leg ' + (i + 1) + ' · ' + (leg.from || '?') + ' – ' + (leg.to || '?'));
      th.colSpan = 5; th.scope = 'rowgroup';
      name.className = 'legName'; name.appendChild(th);
      nums.append(...[time(leg.on), time(leg.off), r.times[i] || '–', leg.pob || '–', leg.cls || '–'].map(v => el('td', v)));
      return [name, nums];
    }));
    $('checkTotal').textContent = r.total.toFixed(2);
    $('checkFuel').textContent = r.fuel;
    $('leftOut').textContent = f.leftOut.length ? 'Not in the total: ' + (f.leftOut.length > 1 ? 'legs ' : 'leg ') + f.leftOut.join(', ') + '.' : '';
    // a line on Check only (Danny): it never holds back sending
    const list = f.block.concat(f.advice, rec.date === today() ? [] : ['The date is not today.']);
    $('findings').replaceChildren(...list.map(t => finding(t)));
    let cut = [];
    try { cut = await window.Pdf.check(template, rec, r, address); }
    catch (e) { cut = ['The PDF could not be tried out. (' + e.name + ')']; }
    if (run !== checked) return; // the record changed meanwhile
    $('findings').append(...cut.map(t => finding(t)));
    if (!list.length && !cut.length) $('findings').appendChild(finding('Nothing looks wrong.', true));
  }

  // Safari's Undo can empty a field on a hidden screen without telling: put back what is saved
  function refill() {
    const put = (field, value) => { field.value = ''; field.value = value; };
    put($('task'), draft().task);
    put($('address'), window.State.addressOf(state, draft().client));
    put($('email'), state.email);
    draft().legs.forEach((leg, i) => ['on', 'off', 'pob', 'cls'].forEach(k => put(at($('legList').children[i], k), leg[k])));
  }

  function show(name) {
    if ($('saveError').hidden) refill();
    document.querySelectorAll('main section').forEach(s => { s.hidden = s.id !== name; });
    document.querySelectorAll('nav button').forEach(b => {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    $('msg').textContent = ''; warned = ''; // an old message would speak about old entries
    $('copyState').textContent = '';
    $('backupState').textContent = '';
    $('deleteState').textContent = '';
    fitTask(); // a hidden field cannot be measured
    if (name === 'check') paintCheck();
    if (name === 'send') paintPreview();
  }

  $('task').addEventListener('input', () => { draft().task = $('task').value.trim(); fitTask(); mark(); save(); });
  // while the date is half typed the field is empty: keep the old date until it is complete
  const takeDate = () => {
    // Safari keeps a two-digit year as 0026: read 0021 to 0029 as 2021 on (0020 is a half-typed year)
    const value = $('date').value.replace(/^00(2[1-9])-/, '20$1-');
    // while the year is being typed it passes through 0002, 0020, 0202
    if (!/^20[2-9]\d-/.test(value)) return false;
    draft().date = value; draft().dateChosen = true; save(); showDate();
    $('dateError').hidden = true;
    return true;
  };
  let dateErrorTimer = 0;
  // a date that was typed and not taken is said, over any screen
  const refuseDate = () => {
    const [y, m, day] = draft().date.split('-');
    $('dateError').textContent = 'Date not taken. It is still ' + Number(day) + ' ' + MONTHS[m - 1] + ' ' + y + '.';
    $('dateError').hidden = false;
    clearTimeout(dateErrorTimer);
    dateErrorTimer = setTimeout(() => { $('dateError').hidden = true; }, 6000);
  };
  $('date').addEventListener('change', takeDate);
  // a desktop browser opens its calendar only from the small icon, which is hidden here
  $('date').addEventListener('click', () => { try { $('date').showPicker(); } catch (e) { /* the phone opens it by itself */ } });
  // Safari says blur before change: take a typed date first, then put the field back
  $('date').addEventListener('blur', () => {
    const typed = $('date').value;
    if (typed ? typed !== draft().date && !takeDate() : $('date').validity.badInput) refuseDate();
    $('date').value = draft().date;
  });
  Object.keys(PICKS).forEach(id => $(id).addEventListener('change', () => {
    if ($(id).value === ADD) {
      $(id).value = draft()[id];
      $(id).blur();
      return askName(PICKS[id], name => { draft()[id] = name; });
    }
    draft()[id] = $(id).value;
    window.State.prune(state);
    save(); paint();
  }));
  $('address').addEventListener('input', () => {
    if (draft().client) { state.addr[draft().client] = $('address').value; save(); }
    notes();
  });
  const addOk = () => {
    const name = window.State.addName(state, adding.list, $('addName').value);
    if (!name) return;
    adding.set(name);
    window.State.prune(state);
    $('add').close();
    save(); paint();
    // the screen was redrawn: a keyboard stays where it was
    if (!$('names').hidden) $('add-' + adding.list).focus({ preventScroll: true });
  };
  $('addOk').addEventListener('click', addOk);
  $('addName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addOk(); } });
  $('addCancel').addEventListener('click', () => $('add').close());

  document.querySelectorAll('[data-op]').forEach(b => b.addEventListener('click', () => { draft().op = b.dataset.op; save(); paint(); }));
  $('newRecord').addEventListener('click', () => ask('Start a new record?', 'The task number and the legs are cleared, and the date is set to today. Saved names stay.', 'Start new', () => {
    window.State.newRecord(state, today());
    $('msg').textContent = '';
    $('copyState').textContent = '';
    $('legsFull').textContent = '';
    save(); paint();
  }));
  $('keep').addEventListener('click', () => $('confirm').close());
  $('clear').addEventListener('click', () => {
    if (performance.now() - askedAt < 600) return; // the second tap of a double tap has not read the question
    $('confirm').close(); confirmed();
  });

  $('addLeg').addEventListener('click', e => {
    if (e.detail > 1) return; // the second tap of a double tap adds no second leg
    if (!window.State.addLeg(state)) {
      $('legsFull').textContent = 'The form has 13 rows. For more legs, make a second record.';
      $('legsFull').scrollIntoView({ block: 'nearest' });
      return;
    }
    save(); paint();
    $('legList').lastElementChild.scrollIntoView({ block: 'start' });
  });

  // an opened note must not stay hidden behind the tab bar
  document.querySelectorAll('.how').forEach(how => how.addEventListener('toggle', () => { if (how.open) how.scrollIntoView({ block: 'nearest' }); }));

  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));

  const showForm = () => { $('formLabel').textContent = template ? 'Replace the form' : 'PDF file'; $('formState').textContent = template ? 'Form loaded on this device.' : 'No form loaded yet.'; paintPreview(); };
  $('form').addEventListener('change', async () => {
    const file = $('form').files[0];
    $('form').value = ''; // the same file, changed, can be chosen again
    if (!file) return;
    const before = deletions;
    try {
      if (file.size > 5e6) throw new Error('too big');
      const bytes = await file.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('not a PDF');
      await window.Pdf.open(bytes.slice(0)); // a wrong file must not replace the good one
      if (before !== deletions) return; // everything was deleted while the file was read
      let stored = true;
      try { await window.Store.saveTemplate(bytes); } catch (e) { stored = false; }
      if (before !== deletions) return stored ? window.Store.removeTemplate() : undefined; // deleted during the write
      template = bytes;
      $('msg').textContent = ''; warned = '';
      showForm();
      if (!stored) $('formState').textContent = 'Form loaded for now. This device could not keep it: load it again next time.';
    } catch (e) {
      const filled = e.name === 'FilledForm';
      const why = filled ? 'That one is already filled in. ' : /encrypt/i.test(e.message) ? 'That PDF has a password. ' : 'That is not your empty form. ';
      $('formState').textContent = why + (template ? 'The form loaded before is kept.' : filled ? 'Choose your empty form.' : 'Choose your empty form as a PDF.');
    }
  });

  $('email').addEventListener('input', () => { state.email = $('email').value.trim(); $('copyState').textContent = ''; save(); });
  // an answer is never left behind the tab bar: an unread warning must not be sent past
  const tell = (id, text) => { $(id).textContent = text; if (text) $(id).scrollIntoView({ block: 'nearest' }); };
  $('copy').addEventListener('click', async () => {
    const say = text => tell('copyState', text);
    if (!state.email) return say('Type the office address first.');
    try {
      await navigator.clipboard.writeText(state.email);
      say('Copied. Paste it into “To” in Mail.');
    } catch (e) { say('Could not copy. Select the address above and copy it yourself.'); }
  });

  $('make').addEventListener('click', async () => {
    const say = text => tell('msg', text);
    const rec = draft(), address = window.State.addressOf(state, rec.client);
    const found = window.Calc.findings(rec, address), advice = found.advice.slice();
    if (!template) return say('Load your empty form first.');
    if (found.block.length) return say(found.block.join(' '));
    // other findings are advice: show them, and send on a second tap
    try {
      const bytes = await window.Pdf.make(template, rec, found.result, address);
      advice.push(...bytes.warnings); // cut or replaced text is told before anything leaves
      const key = JSON.stringify([rec, advice]);
      if (advice.length && warned !== key) { warned = key; warnedAt = performance.now(); return say(advice.join(' ') + ' Tap again to send anyway.'); }
      if (advice.length && performance.now() - warnedAt < 1000) return; // a double tap has not read the warning
      if (performance.now() - sentAt < 1000) return; // a double tap sends once
      sentAt = performance.now();
      const how = await window.Share.send(bytes, 'DFR-' + (rec.task.replace(/[^\w-]/g, '') || 'record') + '-' + rec.date + '.pdf');
      say({ shared: 'Handed to the share menu.', saved: 'PDF saved. Attach it to your mail.', cancelled: 'Sharing cancelled.' }[how]);
    } catch (e) {
      say(e.name === 'InvalidStateError' ? 'The share menu is already open. If you do not see it, reload the page.' : 'The PDF could not be made or shared. Nothing was sent. (' + e.name + ')');
    }
  });

  // Backup (F8): the names and addresses as a file, and back again
  const backupSay = text => {
    $('backupState').textContent = text;
    if (text) $('backupState').scrollIntoView({ block: 'nearest' }); // never left behind the tab bar
  };
  $('backup').addEventListener('click', async () => {
    if (performance.now() - backedAt < 1000) return; // a double tap saves once
    backedAt = performance.now();
    backupSay('');
    save();
    // if this device cannot save, the file is the one way to keep what is on the screen
    const text = $('saveError').hidden ? window.Store.exportBackup() : JSON.stringify(window.State.backup(state), null, 1);
    // a phone or iPad offers "Save to Files" in the share menu; a computer just saves the file
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const send = share => window.Share.send(text, 'DFR-backup-' + today() + '.json', 'application/json', share);
    try {
      // a share menu that refuses the file must not leave him without one
      const how = await send(touch).catch(e => { if (e.name === 'InvalidStateError') throw e; return send(false); });
      const b = window.State.backup(state), bare = !b.email && !Object.values(b.lists).some(l => l.some(n => n !== 'MAL'));
      backupSay({ shared: 'Handed to the share menu. “Save to Files” keeps it.', saved: 'Backup file saved with your downloads.', cancelled: 'Sharing cancelled. No backup made.' }[how] + (bare && how !== 'cancelled' ? ' It holds no names of yours yet.' : ''));
    } catch (e) { backupSay(e.name === 'InvalidStateError' ? 'The share menu is already open. If you do not see it, reload the page.' : 'The backup could not be saved. (' + e.name + ')'); }
  });

  const count = (n, one, many) => (n ? [n + ' ' + (n > 1 ? many : one)] : []);
  const summary = p => {
    const parts = [...count(p.added.client, 'client', 'clients'), ...count(p.added.aircraft, 'aircraft', 'aircraft'), ...count(p.added.pilot, 'pilot', 'pilots'),
      ...count(p.added.place, 'place', 'places'), ...count(p.added.supplier, 'supplier', 'suppliers'), ...count(p.addresses, 'address', 'addresses'), ...(p.email ? ['the office email ' + p.state.email] : [])];
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts.join('');
  };
  // what the file has differently is never taken over, but it is said
  const kept = p => {
    const parts = [...count(p.differs.addresses, 'address', 'addresses'), ...(p.differs.email ? ['the office email'] : [])];
    const many = p.differs.addresses + (p.differs.email ? 1 : 0) > 1;
    const bad = p.differs.badEmail ? ' The office email in the file is not one single address: type it on Send.' : '';
    return (parts.length ? ' In the file, ' + parts.join(' and ') + (many ? ' are' : ' is') + ' different: yours ' + (many ? 'are' : 'is') + ' kept.' : '') + bad;
  };
  const NOTHING = 'Nothing to add: every name in that file is already on this device.';
  $('restore').addEventListener('click', () => $('backupFile').click());
  $('backupFile').addEventListener('change', async () => {
    const file = $('backupFile').files[0];
    $('backupFile').value = ''; // the same file can be chosen again
    if (!file) return;
    backupSay('');
    let found = null;
    try { if (file.size <= 1e6) found = window.Store.importBackup(await file.text()); } catch (e) { /* unreadable: refused below */ }
    if (!found) return backupSay('That is not a backup from this page. Nothing was changed.');
    const plan = window.State.restore(state, found), what = summary(plan);
    if (!what) return backupSay(NOTHING + kept(plan));
    const rest = plan.dropped.length ? ' MAL is not in the file, so it leaves your suppliers.' : ' Nothing on this device is removed.';
    ask('Restore from this file?', 'It adds ' + what + '.' + kept(plan) + rest, 'Restore', () => {
      const now = window.State.restore(state, found);
      if (!summary(now)) return backupSay(NOTHING + kept(now)); // another tab was quicker
      if (!window.Store.save(now.state)) return backupSay('Not saved. Nothing was changed.');
      Object.assign(state, now.state);
      $('saveError').hidden = true;
      paint();
      $('restore').focus({ preventScroll: true });
      backupSay('Restored: ' + summary(now) + '.');
    }, true);
  });

  // Delete all data (security gate 19)
  const forgetForm = () => { deletions++; template = null; $('form').value = ''; showForm(); };
  // a message could still quote a name
  const forgetMessages = () => {
    warned = '';
    ['msg', 'copyState', 'legsFull', 'backupState'].forEach(id => { $(id).textContent = ''; });
    $('addName').value = '';
  };
  $('deleteAll').addEventListener('click', () => ask('Delete all data?', 'Your names and addresses, the office email, the record you are filling in and your empty form are removed from this page. This cannot be undone. Saved PDFs and backup files stay, and so does the offline copy of the page, which holds none of your data. Safari and the Home Screen app keep their own data: delete in both.', 'Delete all data', async () => {
    deletions++; // whatever is still loading is dropped
    const done = await window.Store.clear();
    if (done.names) {
      Object.assign(state, window.State.normalize(null, today()));
      $('saveError').hidden = true;
      forgetMessages();
    }
    if (done.form) forgetForm();
    paint();
    $('deleteAll').focus({ preventScroll: true });
    $('deleteState').textContent = done.names && done.form ? 'Deleted: this page holds none of your data here.'
      : done.names ? 'Deleted, except the empty form. Reload the page and try again.'
        : done.form ? 'Only the empty form is deleted. Your names and record are still here.' : 'Nothing could be deleted.';
    $('deleteState').scrollIntoView({ block: 'nearest' });
  }));

  // left open overnight: a record not yet started takes the new day (as it would on opening)
  const newDay = () => {
    const d = draft();
    if (document.hidden || d.task || d.dateChosen || d.date === today() || d.legs.some(l => l.on || l.off)) return;
    d.date = today();
    paint();
  };
  document.addEventListener('visibilitychange', newDay);
  // Back can bring an old page back, or put old text into the fields: show what is saved, never that
  window.addEventListener('pageshow', e => {
    if (e.persisted && $('saveError').hidden) return location.reload(); // unsaved entries are not thrown away
    paint();
    newDay();
    if (e.persisted) setTimeout(paint, 100); // Safari empties some fields just after this
  });

  // another tab saved: take its data, so this tab does not write an old copy over it
  window.addEventListener('storage', e => {
    // other apps on this web address are none of our business: reloading would drop unsaved entries
    if (e.key && e.key !== 'dfr.v1') return;
    if (e.key === 'dfr.v1' && e.newValue === null) { forgetForm(); forgetMessages(); } // deleted there
    // a question asked about the old record must not be answered on the new one
    ['add', 'confirm'].forEach(id => $(id).close());
    const before = state.email;
    Object.assign(state, window.State.normalize(window.Store.load(), today()));
    if (state.email !== before) $('copyState').textContent = '';
    paint();
  });

  const opened = deletions;
  window.Store.getTemplate().then(async t => {
    // a filled form kept from before must not be written over, a damaged one is no form
    const bad = t ? await window.Pdf.open(t.slice(0)).then(() => '', e => (e.name === 'FilledForm' ? 'is already filled in' : 'cannot be read')) : '';
    if (opened !== deletions) return;
    template = template || (bad ? null : t) || null;
    showForm();
    if (bad && !template) $('formState').textContent = 'The form kept on this device ' + bad + '. Load your empty form.';
  }).catch(() => { $('formState').textContent = 'This browser cannot keep the form.'; });
  paint();

  // F9: sw.js keeps a copy of the page on the device; look for a newer one whenever the page comes back into view
  const offline = text => { $('offlineState').textContent = text; };
  const NO_COPY = 'No copy could be saved: it needs internet to open.';
  const NOT_YET = 'Not saved yet: open it again with internet.';
  // Safari and the Home Screen app each keep their own copy, so say which one this is about
  const installed = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  const SAVED = installed ? 'Copy saved: it opens without internet.' : 'Copy saved here: opens without internet.';
  // "Copy saved" only when the page, its stylesheet and every script really are on the device
  const needed = ['index.html', ...[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e => e.src || e.href)];
  async function lookForCopy(tries) {
    const found = await Promise.all(needed.map(u => caches.match(new URL(u, location.href))));
    if (found.every(Boolean)) return offline(SAVED);
    offline(NOT_YET);
    if (tries) setTimeout(() => lookForCopy(tries - 1), 3000); // it may be being saved again
  }
  if (navigator.serviceWorker) {
    offline('Saving a copy for use without internet…');
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        reg.update().catch(() => {});
        if (reg.active) lookForCopy(0); // the device may have cleared it meanwhile
      });
      // a first copy that fails must not stay on "Saving"
      const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'redundant' && !reg.active) offline(NOT_YET); });
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
    }).catch(() => offline(NO_COPY)); // without it the page still runs, with internet
    navigator.serviceWorker.ready.then(() => lookForCopy(10));
  } else offline(NO_COPY);
})();
