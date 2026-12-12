/*
 * Kontrola spustenia v prehliadači tabletu alebo mobilu.
 * Zámerne v starom JavaScripte (ES5), aby fungovala aj v prehliadači, ktorý zvyšok aplikácie nespustí.
 * Ak sa aplikácia do 12 s nespustí alebo nastane chyba pri štarte, namiesto bielej stránky ukáže, čo sa stalo.
 */
(function () {
  if (!/^https?:$/.test(location.protocol)) return; // v počítačovej aplikácii a v náhľade nie
  var errors = [];
  var shown = false;
  function started() { return !!(window.FM && window.FM.started); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function chromeVersion() { var m = navigator.userAgent.match(/(?:Chrome|CriOS)\/(\d+)/); return m ? Number(m[1]) : null; }

  function show(reason) {
    if (shown || started()) return;
    shown = true;
    var v = chromeVersion();
    var old = v !== null && v < 80;
    var box = document.createElement('div');
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:#eef1f5;color:#1a2230;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;';
    box.innerHTML = '<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #d5dbe4;border-radius:14px;padding:22px">' +
      '<h1 style="font-size:24px;margin:0 0 8px">Filamentár sa nespustil</h1>' +
      '<p style="margin:0 0 12px">' + esc(reason) + '</p>' +
      (old ? '<p style="margin:0 0 12px"><b>Prehliadač je príliš starý (Chrome ' + v + ').</b> Aktualizuj Chrome v Obchode Play, alebo skús iný prehliadač, napríklad Firefox.</p>' : '') +
      '<p style="margin:0 0 6px"><b>Skús:</b></p><ul style="margin:0 0 12px;padding-left:20px">' +
      '<li>Obnoviť stránku.</li><li>Otvoriť odkaz v Chrome alebo Safari, nie v okne čítačky QR kódov.</li>' +
      '<li>Skontrolovať, či je tablet v rovnakej Wi-Fi ako počítač (nie v sieti pre hostí).</li></ul>' +
      '<p style="margin:0 0 4px;color:#5b6577;font-size:14px">Ak to nepomôže, pošli tieto údaje:</p>' +
      '<pre style="white-space:pre-wrap;word-break:break-word;background:#f3f5f8;border-radius:8px;padding:10px;font-size:12px;margin:0">' +
      esc(navigator.userAgent) + '\n' + esc(errors.join('\n') || 'Bez chybového hlásenia.') + '</pre>' +
      '<p style="margin:12px 0 0"><button onclick="location.reload()" style="font:inherit;padding:8px 16px;border-radius:8px;border:0;background:#2450d8;color:#fff">Obnoviť stránku</button></p></div>';
    (document.body || document.documentElement).appendChild(box);
  }

  window.addEventListener('error', function (e) {
    errors.push((e.message || 'Chyba') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
    if (!started()) setTimeout(function () { show('Pri spúšťaní nastala chyba.'); }, 1500);
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    errors.push('Nespracovaná chyba: ' + (r && r.message ? r.message : String(r)));
  });
  window.FMBootError = function (err) {
    errors.push(err && err.message ? err.message : String(err));
    show('Nepodarilo sa načítať dáta z počítača.');
  };
  setTimeout(function () { show('Aplikácia sa nenačítala ani po 12 sekundách.'); }, 12000);
})();
