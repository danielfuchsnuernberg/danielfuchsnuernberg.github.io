// Writes one record onto the empty form (CONTRACTS.md).
(function () {
  'use strict';
  const SIZE = 18, MIN = 12; // 12 pt on this large page prints as about 6 pt on A4
  window.Pdf = {
    ready: () => !!window.PDFLib,
    // throws unless the file is the one-page form of the expected size
    async open(template) {
      const doc = await window.PDFLib.PDFDocument.load(template), L = window.Layout;
      if (doc.getPageCount() !== 1) throw new Error('The form must be one page.');
      const { width, height } = doc.getPage(0).getSize();
      if (Math.abs(width - L.page[0]) > 1 || Math.abs(height - L.page[1]) > 1) throw new Error('This is not the expected form.');
      return doc;
    },
    async make(template, record, result, address) {
      const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
      const L = window.Layout;
      const doc = await this.open(template), page = doc.getPage(0);
      const legs = record.legs || [];
      if (legs.length > L.rows) throw new Error('The form has ' + L.rows + ' rows.');
      const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const known = new Set(font.getCharacterSet()), warnings = [];
      const clean = value => Array.from(String(value == null ? '' : value).normalize('NFC').replace(/\s+/g, ' ').trim(), c => {
        if (known.has(c.codePointAt(0))) return c;
        warnings.push('A character the PDF cannot print was replaced by "?".');
        return '?';
      }).join('');
      // one value in a box of width w; centred when centre is set; shrinks, then is cut
      const put = (value, x, y, w, opt = {}) => {
        let text = clean(value);
        if (!text) return;
        const f = opt.font || font;
        let size = opt.size || SIZE;
        while (size > MIN && f.widthOfTextAtSize(text, size) > w) size -= 0.5;
        if (f.widthOfTextAtSize(text, size) > w) {
          warnings.push('Too long for its box and cut off: ' + text);
          while (text && f.widthOfTextAtSize(text + '...', size) > w) text = text.slice(0, -1);
          text += '...';
        }
        const left = opt.centre ? x + (w - f.widthOfTextAtSize(text, size)) / 2 : x;
        page.drawText(text, { x: left, y, size, font: f, color: opt.color || rgb(0, 0, 0) });
      };
      const cell = (value, col, y) => { const [a, b] = L.cols[col]; put(value, a + 5, y, b - a - 10, { centre: col !== 'detail' }); };
      const time = text => { const m = window.Calc.parseTime(text); return m === null ? '' : window.Calc.clock(m); };

      put(record.task, L.task.x, L.task.y, L.task.w, { size: 26, font: bold, color: rgb(0.8, 0.1, 0.1) });
      put(record.client, L.client.x, L.client.y, L.client.w);
      const lines = String(address || '').split('\n').map(s => s.trim()).filter(Boolean);
      if (lines.length > L.address.ys.length) warnings.push('Only ' + L.address.ys.length + ' address lines fit.');
      L.address.ys.forEach((y, i) => put(lines[i], L.address.x, y, L.address.w));
      const date = /^(\d{4})-(\d\d)-(\d\d)$/.exec(record.date || '');
      put(record.aircraft, L.head.x, L.head.aircraft, L.head.w);
      put(record.pilot, L.head.x, L.head.pilot, L.head.w);
      put(date ? date[3] + '.' + date[2] + '.' + date[1] : record.date, L.head.x, L.head.date, L.head.w);
      put(record.loc, L.head.x, L.head.loc, L.head.w);
      const ring = L.ring[record.op];
      if (ring) page.drawEllipse({ x: ring.x, y: ring.y, xScale: ring.rx, yScale: ring.ry, borderColor: rgb(0.8, 0.1, 0.1), borderWidth: 2.5 });

      legs.forEach((leg, i) => {
        const y = L.rowBase - L.rowStep * i;
        cell([leg.from, leg.to].filter(Boolean).join(' - '), 'detail', y);
        cell(time(leg.on), 'on', y);
        cell(time(leg.off), 'off', y);
        cell(result.times[i], 'time', y);
        cell(leg.pob, 'pob', y);
        cell(leg.cls, 'cls', y);
        if (i === 0) { cell(result.fuel, 'qty', y); cell(record.floc, 'floc', y); cell(record.sup, 'sup', y); }
      });
      put(result.total.toFixed(2), L.total.x[0], L.total.y, L.total.x[1] - L.total.x[0], { centre: true, font: bold });
      const n = L.pageNumber;
      page.drawRectangle({ x: n.x, y: n.y, width: n.w, height: n.h, color: rgb(1, 1, 1) });

      const bytes = await doc.save();
      bytes.warnings = [...new Set(warnings)];
      return bytes;
    },
  };
})();
