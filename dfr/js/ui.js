// Screens. F1 (Flight) is complete; Legs holds one leg until F2; Send is the thin version until F5/F6.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const state = window.State.normalize(window.Store.load(), today());
  const draft = () => state.draft, leg = () => state.draft.legs[0];
  const PICKS = { client: 'client', aircraft: 'aircraft', pilot: 'pilot', loc: 'place' };
  const ADD = '__add';
  let template = null, warned = '', adding = null;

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

  // an empty value reads differently from a filled one
  const mark = () => ['task', 'client', 'aircraft', 'pilot', 'loc'].forEach(id => $(id).classList.toggle('empty', !$(id).value));

  function paint() {
    const d = draft();
    Object.entries(PICKS).forEach(([id, list]) => {
      const values = state.lists[list].slice();
      if (d[id] && !values.includes(d[id])) values.push(d[id]);
      $(id).replaceChildren(new Option('Choose', ''), ...values.map(v => new Option(v, v)), new Option('Add new…', ADD));
      $(id).value = d[id];
    });
    $('task').value = d.task;
    fitTask();
    $('date').value = d.date;
    showDate();
    $('address').value = window.State.addressOf(state, d.client);
    $('address').readOnly = !d.client;
    $('address').placeholder = d.client ? 'Street or PO box\nTown\nCountry' : 'Choose a client first';
    ['from', 'to', 'on', 'off'].forEach(k => { $(k).value = leg()[k]; });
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
    mark();
    const r = window.Calc.compute(draft());
    $('sum').textContent = r.times[0] ? r.times[0] + ' h · fuel ' + r.fuel : '';
  }

  function show(name) {
    document.querySelectorAll('main section').forEach(s => { s.hidden = s.id !== name; });
    document.querySelectorAll('nav button').forEach(b => {
      if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    fitTask(); // a hidden field cannot be measured
  }

  $('task').addEventListener('input', () => { draft().task = $('task').value.trim(); fitTask(); mark(); save(); });
  // while the date is half typed the field is empty: keep the old date until it is complete
  $('date').addEventListener('change', () => {
    // while the year is being typed it passes through 0002, 0020, 0202
    if (!$('date').value || !$('date').validity.valid) return;
    draft().date = $('date').value; draft().dateChosen = true; save(); showDate();
  });
  // a desktop browser opens its calendar only from the small icon, which is hidden here
  $('date').addEventListener('click', () => { try { $('date').showPicker(); } catch (e) { /* the phone opens it by itself */ } });
  $('date').addEventListener('blur', () => { $('date').value = draft().date; });
  Object.keys(PICKS).forEach(id => $(id).addEventListener('change', () => {
    if ($(id).value === ADD) {
      adding = id;
      $(id).value = draft()[id];
      $('addName').value = '';
      $(id).blur();
      $('add').showModal();
      // a phone shows its keyboard when the field is tapped, not before (it flashed and left)
      if (document.body.classList.contains('keys')) $('addName').focus();
      return;
    }
    draft()[id] = $(id).value;
    save(); paint();
  }));
  $('address').addEventListener('input', () => {
    if (draft().client) { state.addr[draft().client] = $('address').value; save(); }
    notes();
  });
  const addOk = () => {
    const name = window.State.addName(state, PICKS[adding], $('addName').value);
    if (!name) return;
    draft()[adding] = name;
    $('add').close();
    save(); paint();
  };
  $('addOk').addEventListener('click', addOk);
  $('addName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addOk(); } });
  $('addCancel').addEventListener('click', () => $('add').close());

  document.querySelectorAll('[data-op]').forEach(b => b.addEventListener('click', () => { draft().op = b.dataset.op; save(); paint(); }));
  $('newRecord').addEventListener('click', () => $('confirm').showModal());
  $('keep').addEventListener('click', () => $('confirm').close());
  $('clear').addEventListener('click', () => {
    window.State.newRecord(state, today());
    $('confirm').close();
    $('msg').textContent = '';
    save(); paint();
  });

  ['from', 'to', 'on', 'off'].forEach(k => $(k).addEventListener('input', () => {
    if (k === 'on' || k === 'off') $(k).value = $(k).value.replace(/\D/g, '').slice(0, 4);
    leg()[k] = $(k).value;
    save(); notes();
  }));

  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => show(b.dataset.go)));

  const showForm = () => { $('formState').textContent = template ? 'Form loaded on this device.' : 'No form loaded yet.'; };
  $('form').addEventListener('change', async () => {
    const file = $('form').files[0];
    if (!file) return;
    try {
      if (file.size > 5e6) throw new Error('too big');
      const bytes = await file.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new Error('not a PDF');
      await window.Pdf.open(bytes.slice(0)); // a wrong file must not replace the good one
      await window.Store.saveTemplate(bytes);
      template = bytes;
      $('msg').textContent = '';
      showForm();
    } catch (e) { $('formState').textContent = 'That is not your empty form. ' + (template ? 'The form loaded before is kept.' : 'Choose it as a PDF.'); }
  });

  $('make').addEventListener('click', async () => {
    const say = text => { $('msg').textContent = text; };
    const rec = draft(), result = window.Calc.compute(rec);
    if (!template) return say('Load your empty form first.');
    if (window.Calc.parseTime(leg().on) === null || window.Calc.parseTime(leg().off) === null) return say(result.warnings[0].text);
    // other findings are advice: show them, and send on a second tap
    const advice = result.warnings.filter(w => !w.text.startsWith('Engine')).map(w => w.text);
    const missing = [['task', 'Task number'], ['client', 'Client'], ['aircraft', 'Aircraft'], ['pilot', 'Pilot'], ['loc', 'Location']].filter(([k]) => !rec[k]).map(([, label]) => label);
    if (rec.client && !window.State.addressOf(state, rec.client).trim()) missing.push('Address');
    if (missing.length) advice.push('Empty: ' + missing.join(', ') + '.');
    if (!leg().from || !leg().to) advice.push('From or To is empty.');
    try {
      const bytes = await window.Pdf.make(template, rec, result, window.State.addressOf(state, rec.client));
      advice.push(...bytes.warnings); // cut or replaced text is told before anything leaves
      const key = JSON.stringify([rec, advice]);
      if (advice.length && warned !== key) { warned = key; return say(advice.join(' ') + ' Tap again to send anyway.'); }
      const how = await window.Share.send(bytes, 'DFR-' + (rec.task.replace(/[^\w-]/g, '') || 'record') + '-' + rec.date + '.pdf');
      say({ shared: 'Handed to the share menu.', saved: 'PDF saved. Attach it to your mail.', cancelled: 'Sharing cancelled.' }[how]);
    } catch (e) { say('The PDF could not be made or shared. Nothing was sent. (' + e.name + ')'); }
  });

  // another tab saved: take its data, so this tab does not write an old copy over it
  window.addEventListener('storage', () => { Object.assign(state, window.State.normalize(window.Store.load(), today())); paint(); });

  window.Store.getTemplate().then(t => { template = template || t || null; showForm(); }).catch(() => { $('formState').textContent = 'This browser cannot keep the form.'; });
  paint();
})();
