// Share a file (the PDF to Mail, the backup to Files); where that is not possible, save it instead.
(function () {
  'use strict';
  window.Share = {
    async send(bytes, name, type = 'application/pdf', share = true) {
      const file = new File([bytes], name, { type });
      if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return 'shared'; }
        catch (e) { if (e.name === 'AbortError') return 'cancelled'; throw e; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return 'saved';
    },
  };
})();
