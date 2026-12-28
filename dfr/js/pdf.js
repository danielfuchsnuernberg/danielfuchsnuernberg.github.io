// Writes one record onto the empty form (CONTRACTS.md).
(function () {
  'use strict';
  const SIZE = 18, MIN = 12; // 12 pt on this large page prints as about 6 pt on A4
  // the narrow fuel boxes take two lines, split at the space that keeps the longer line shortest
  function fuelLines(text, w, width) {
    const words = text.split(' ');
    if (words.length < 2 || width(text) <= w) return [text];
    const at = k => [words.slice(0, k).join(' '), words.slice(k).join(' ')];
    const wider = k => Math.max(...at(k).map(width));
    let best = 1;
    for (let k = 2; k < words.length; k++) if (wider(k) < wider(best)) best = k;
    return at(best);
  }
  window.Pdf = {
    fuelLines,
    ready: () => !!window.PDFLib,
    // throws unless the file is the empty one-page form of the expected size.
    // Every PDF this app has made names pdf-lib as its producer; the company's own export does not.
    async open(template) {
      const doc = await window.PDFLib.PDFDocument.load(template, { updateMetadata: false }), L = window.Layout;
      if (/^pdf-lib/.test(doc.getProducer() || '')) throw Object.assign(new Error('This form is already filled in.'), { name: 'FilledForm' });
      if (doc.getPageCount() !== 1) throw new Error('The form must be one page.');
      const { width, height } = doc.getPage(0).getSize();
      // a shifted, cropped or turned page would put the values where nobody sees them
      const page = doc.getPage(0), box = page.getMediaBox(), crop = page.getCropBox();
      if (box.x || box.y || page.getRotation().angle % 360 || ['x', 'y', 'width', 'height'].some(k => Math.abs(crop[k] - box[k]) > 1)) throw new Error('This is not the expected form.');
      if (Math.abs(width - L.page[0]) > 1 || Math.abs(height - L.page[1]) > 1) throw new Error('This is not the expected form.');
      return doc;
    },
    // what make() would say about cut or replaced text, on an empty page where no form is loaded yet
    async check(template, record, result, address) {
      let page = template;
      if (!page) {
        const blank = await window.PDFLib.PDFDocument.create();
        blank.addPage(window.Layout.page);
        blank.setProducer('DFR empty page');
        page = await blank.save();
      }
      return (await this.make(page, record, result, address)).warnings;
    },
    async make(template, record, result, address) {
      const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
      const L = window.Layout;
      const doc = await this.open(template), page = doc.getPage(0);
      const legs = record.legs || [];
      if (legs.length > L.rows) throw new Error('The form has ' + L.rows + ' rows.');
      const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const known = new Set(font.getCharacterSet()), warnings = [];
      const clean = (value, name) => Array.from(String(value == null ? '' : value).normalize('NFC').replace(/\s+/g, ' ').trim(), c => {
        if (known.has(c.codePointAt(0))) return c;
        warnings.push(name + ': a character the PDF cannot print was replaced by "?".');
        return '?';
      }).join('');
      // one value in a box of width w; centred when centre is set; shrinks, then is cut
      const put = (value, x, y, w, opt = {}) => {
        let text = clean(value, opt.name);
        if (!text) return;
        const f = opt.font || font;
        let size = opt.size || SIZE;
        while (size > MIN && f.widthOfTextAtSize(text, size) > w) size -= 0.5;
        if (f.widthOfTextAtSize(text, size) > w) {
          warnings.push(opt.name + ': too long for its box and cut off: ' + (opt.whole || text));
          while (text && f.widthOfTextAtSize(text + '...', size) > w) text = text.slice(0, -1);
          text += '...';
        }
        const left = opt.centre ? x + (w - f.widthOfTextAtSize(text, size)) / 2 : x;
        page.drawText(text, { x: left, y, size, font: f, color: opt.color || rgb(0, 0, 0) });
      };
      const cell = (value, col, y, name) => { const [a, b] = L.cols[col]; put(value, a + 5, y, b - a - 10, { centre: col !== 'detail', name }); };
      // a fuel name that would be cut goes on two small lines
      const fuelName = (value, col, y, name) => {
        const [a, b] = L.cols[col], w = b - a - 10, whole = clean(value, name);
        const lines = fuelLines(whole, w, t => font.widthOfTextAtSize(t, MIN));
        if (lines.length === 1) return cell(value, col, y, name);
        lines.forEach((line, i) => put(line, a + 5, y + 8 - 12.5 * i, w, { size: MIN, centre: true, name, whole }));
      };
      const time = text => { const m = window.Calc.parseTime(text); return m === null ? '' : window.Calc.clock(m); };

      put(record.task, L.task.x, L.task.y, L.task.w, { size: 26, font: bold, color: rgb(0.8, 0.1, 0.1), name: 'Task number' });
      put(record.client, L.client.x, L.client.y, L.client.w, { name: 'Client' });
      const lines = String(address || '').split('\n').map(s => s.trim()).filter(Boolean);
      if (lines.length > L.address.ys.length) warnings.push('Only ' + L.address.ys.length + ' address lines fit.');
      L.address.ys.forEach((y, i) => put(lines[i], L.address.x, y, L.address.w, { name: 'Address line ' + (i + 1) }));
      const date = /^(\d{4})-(\d\d)-(\d\d)$/.exec(record.date || '');
      put(record.aircraft, L.head.x, L.head.aircraft, L.head.w, { name: 'Aircraft' });
      put(record.pilot, L.head.x, L.head.pilot, L.head.w, { name: 'Pilot' });
      put(date ? date[3] + '.' + date[2] + '.' + date[1] : record.date, L.head.x, L.head.date, L.head.w, { name: 'Date' });
      put(record.loc, L.head.x, L.head.loc, L.head.w, { name: 'Location' });
      const ring = L.ring[record.op];
      if (ring) page.drawEllipse({ x: ring.x, y: ring.y, xScale: ring.rx, yScale: ring.ry, borderColor: rgb(0.8, 0.1, 0.1), borderWidth: 2.5 });

      legs.forEach((leg, i) => {
        const y = L.rowBase - L.rowStep * i, n = 'Leg ' + (i + 1) + ' ';
        cell([leg.from, leg.to].filter(Boolean).join(' - '), 'detail', y, n + 'From and To');
        cell(time(leg.on), 'on', y, n + 'engine ON');
        cell(time(leg.off), 'off', y, n + 'engine OFF');
        cell(result.times[i], 'time', y, n + 'time');
        cell(leg.pob, 'pob', y, n + 'POB');
        cell(leg.cls, 'cls', y, n + 'Class');
        if (i === 0) { cell(result.fuel, 'qty', y, 'Fuel quantity'); fuelName(record.floc, 'floc', y, 'Fuel location'); fuelName(record.sup, 'sup', y, 'Supplier'); }
      });
      put(result.total.toFixed(2), L.total.x[0], L.total.y, L.total.x[1] - L.total.x[0], { centre: true, font: bold, name: 'Total' });
      const n = L.pageNumber;
      page.drawRectangle({ x: n.x, y: n.y, width: n.w, height: n.h, color: rgb(1, 1, 1) });

      doc.setProducer('pdf-lib (DFR record)'); // open() refuses this as an empty form
      doc.setModificationDate(new Date());
      const bytes = await doc.save();
      bytes.warnings = [...new Set(warnings)];
      return bytes;
    },
  };
})();
