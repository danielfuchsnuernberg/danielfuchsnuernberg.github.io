// Thin first version: one flight, one leg, to prove the whole round trip.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = window.Store.load(), ids = ['task', 'from', 'to', 'on', 'off'];
  let template = null;
  let warned = '';
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const record = () => ({ date: today(), task: $('task').value.trim(), legs: [{ from: $('from').value.trim(), to: $('to').value.trim(), on: $('on').value, off: $('off').value, nsd: false }] });

  function paint() {
    const r = window.Calc.compute(record());
    $('sum').textContent = r.times[0] ? r.times[0] + ' h · fuel ' + r.fuel : '';
  }
  function showForm() { $('formState').textContent = template ? 'Form loaded on this device.' : 'No form loaded yet.'; }

  ids.forEach(id => {
    $(id).value = (state.draft || {})[id] || '';
    $(id).addEventListener('input', () => {
      if (id === 'on' || id === 'off') $(id).value = $(id).value.replace(/\D/g, '').slice(0, 4);
      state.draft = Object.assign(state.draft || {}, { [id]: $(id).value });
      if (!window.Store.save(state)) $('msg').textContent = 'Not saved on this device.';
      paint();
    });
  });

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

  $('send').addEventListener('click', async () => {
    const say = text => { $('msg').textContent = text; };
    const rec = record(), result = window.Calc.compute(rec);
    if (!template) return say('Load your empty form first.');
    const leg = rec.legs[0];
    if (window.Calc.parseTime(leg.on) === null || window.Calc.parseTime(leg.off) === null) return say(result.warnings[0].text);
    // other findings are advice: show them, and send on a second tap
    const advice = result.warnings.map(w => w.text);
    if (!rec.task) advice.push('Task number is empty.');
    if (!leg.from || !leg.to) advice.push('From or To is empty.');
    const key = JSON.stringify([rec, advice]);
    if (advice.length && warned !== key) { warned = key; return say(advice.join(' ') + ' Tap again to send anyway.'); }
    if (!window.Pdf.ready()) return say('The PDF part is not installed yet.');
    try {
      const bytes = await window.Pdf.make(template, rec, result);
      // address comes with the client list (F1); none in this thin version
      const how = await window.Share.send(bytes, 'DFR-' + (rec.task.replace(/[^\w-]/g, '') || 'record') + '-' + rec.date + '.pdf');
      say({ shared: 'Handed to the share menu.', saved: 'PDF saved. Attach it to your mail.', cancelled: 'Sharing cancelled.' }[how] + (bytes.warnings.length ? ' Check the PDF: ' + bytes.warnings.join(' ') : ''));
    } catch (e) { say('The PDF could not be made or shared. Nothing was sent. (' + e.name + ')'); }
  });

  window.Store.getTemplate().then(t => { template = template || t || null; showForm(); }).catch(() => { $('formState').textContent = 'This browser cannot keep the form.'; });
  paint();
})();
