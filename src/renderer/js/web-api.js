/*
 * Filamentár v prehliadači tabletu alebo mobilu: window.api cez sieť k Filamentáru v počítači.
 * Načíta sa len vtedy, keď stránku servíruje počítačová aplikácia (Nastavenia → Prístup z tabletu).
 * Rovnaké mená funkcií ako src/main/preload.js – test test/web.test.js kontroluje, že sedia.
 */
(function () {
  if (window.api || !/^https?:$/.test(location.protocol)) return;
  const FM = window.FM = window.FM || {};
  const KEY_STORE = 'filamentar-web-key';

  // kľúč príde v QR kóde ako #k=…; uloží sa v tomto prehliadači a z adresy sa odstráni
  const m = location.hash.match(/[#&]k=([A-Za-z0-9_-]{16,})/);
  if (m) { try { localStorage.setItem(KEY_STORE, m[1]); } catch (e) { /* */ } history.replaceState(null, '', location.pathname); }
  let key = '';
  try { key = localStorage.getItem(KEY_STORE) || ''; } catch (e) { /* */ }
  const cid = Math.random().toString(36).slice(2, 12);

  const CALLS = {
    getData: 'data:get', setSettings: 'settings:set', upsert: 'item:upsert', remove: 'item:remove', saveJob: 'job:save', removeJob: 'job:remove',
    printerConnect: 'printer:connect', printerDisconnect: 'printer:disconnect', printerCommand: 'printer:command', printerTest: 'printer:test',
    printerSnapshots: 'printer:snapshots', printerFinishNow: 'printer:finishNow', printerThumb: 'printer:thumb', printerRetrySlice: 'printer:retrySlice',
    cameraStart: 'camera:start', cameraStop: 'camera:stop', plugRead: 'plug:read', cloudStatus: 'cloud:status', cloudDevices: 'cloud:devices', qrSvg: 'qr:svg',
    mobileSnapshot: 'mobile:snapshot', mobilePreview: 'mobile:preview', mobileApply: 'mobile:apply', offlineHtml: 'offline:html'
  };
  const EVENTS = {
    onSliceFile: 'slice:file', onSliceOpen: 'slice:open', onUpdateStatus: 'update:status', onWebStatus: 'web:status',
    onPrinterUpdate: 'printer:update', onPrinterStatus: 'printer:status', onPrinterInfo: 'printer:info', onPrinterLog: 'printer:log',
    onCommandResult: 'printer:cmdResult', onCameraFrame: 'camera:frame', onCameraError: 'camera:error', onDataChanged: 'data:changed',
    onAutoJob: 'job:auto', onToast: 'app:toast', onMenu: 'app:menu'
  };
  const ONLY_PC = 'Toto sa dá urobiť len vo Filamentári v počítači.';

  // ---------- prenos binárnych dát ----------
  const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const bytesToB64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const decode = v => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(decode);
    if (typeof v.__b64 === 'string' && Object.keys(v).length === 1) return b64ToBytes(v.__b64);
    const o = {}; Object.keys(v).forEach(k => { o[k] = decode(v[k]); }); return o;
  };
  const encode = v => {
    if (v === null || typeof v !== 'object') return v;
    if (v instanceof Uint8Array) return { __b64: bytesToB64(v) };
    if (v instanceof ArrayBuffer) return { __b64: bytesToB64(new Uint8Array(v)) };
    if (Array.isArray(v)) return v.map(encode);
    const o = {}; Object.keys(v).forEach(k => { o[k] = encode(v[k]); }); return o;
  };

  // ---------- spojenie ----------
  const subs = {};
  const emit = (ch, args) => (subs[ch] || []).slice().forEach(fn => { try { fn(...args); } catch (e) { console.error(e); } });
  const on = ch => cb => { (subs[ch] = subs[ch] || []).push(cb); return () => { subs[ch] = subs[ch].filter(f => f !== cb); }; };

  let banner = null;
  const showBanner = text => {
    if (!banner) { banner = document.createElement('div'); banner.className = 'web-banner'; banner.setAttribute('role', 'status'); document.body.appendChild(banner); }
    banner.textContent = text; banner.hidden = !text;
  };

  async function call(ch, ...args) {
    let res;
    try {
      res = await fetch('/api/call', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Filamentar-Key': key, 'X-Filamentar-Client': cid }, body: JSON.stringify({ ch, args: encode(args) }), cache: 'no-store' });
    } catch (e) {
      showBanner('Počítač s Filamentárom nie je dostupný. Je zapnutý a v rovnakej sieti?');
      throw new Error('Počítač s Filamentárom nie je dostupný.');
    }
    if (res.status === 401) { pairing('Prístupový kľúč už neplatí. Naskenuj nový QR kód v Nastaveniach Filamentára v počítači.'); throw new Error('Neplatný prístupový kľúč.'); }
    const out = await res.json().catch(() => ({ ok: false, error: 'Neplatná odpoveď počítača.' }));
    if (res.status !== 200 && !out.error) out.error = 'Chyba ' + res.status;
    if (!out.ok) throw new Error(out.error || 'Volanie zlyhalo.');
    return decode(out.result);
  }

  let es = null, lostTimer = null, wasLost = false;
  function connectEvents() {
    if (es) es.close();
    es = new EventSource(`/api/events?k=${encodeURIComponent(key)}&cid=${cid}`);
    es.onmessage = ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.ch === 'web:hello') {
        clearTimeout(lostTimer); showBanner('');
        if (wasLost) { wasLost = false; emit('data:changed', ['all']); call('printer:snapshots').then(s => Object.keys(s || {}).forEach(id => emit('printer:update', [id, s[id].snap, s[id].active]))).catch(() => {}); }
        return;
      }
      emit(msg.ch, decode(msg.args) || []);
    };
    es.onerror = () => {
      clearTimeout(lostTimer);
      lostTimer = setTimeout(() => { wasLost = true; showBanner('Spojenie s počítačom sa prerušilo. Skúšam sa znova pripojiť…'); }, 4000);
    };
  }

  // ---------- spárovanie ----------
  function pairing(message) {
    try { localStorage.removeItem(KEY_STORE); } catch (e) { /* */ }
    key = '';
    if (es) es.close();
    FM.started = true; // spárovacia obrazovka je tiež platný stav, kontrola spustenia ju neprekryje
    const show = () => {
      document.body.innerHTML = `<div class="web-pair"><div class="web-pair-card">
        <div class="web-pair-logo">${FM.logoSvg ? FM.logoSvg(56) : ''}</div>
        <h1>Filamentár</h1>
        <p>${message || 'Tento tablet ešte nie je spárovaný s Filamentárom v počítači.'}</p>
        <ol><li>V počítači otvor Filamentár → <b>Nastavenia → Prístup z tabletu a mobilu</b> a zapni ho.</li>
          <li>Naskenuj QR kód fotoaparátom tabletu. Otvorí sa táto stránka už spárovaná.</li></ol>
        <p class="muted">Alebo vlož prístupový kľúč, ktorý je pod QR kódom:</p>
        <form class="web-pair-form"><input class="input" name="k" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Prístupový kľúč" aria-label="Prístupový kľúč"><button class="btn primary">Pripojiť</button></form>
      </div></div>`;
      document.querySelector('.web-pair-form').addEventListener('submit', e => {
        e.preventDefault();
        const v = e.target.k.value.trim().replace(/^.*#k=/, '');
        if (v.length < 16) return;
        try { localStorage.setItem(KEY_STORE, v); } catch (err) { /* */ }
        location.reload();
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
    // odkaz z QR kódu otvorený v tej istej karte mení len #k=… – stránka sa vtedy načíta znova
    window.addEventListener('hashchange', () => { if (/[#&]k=[A-Za-z0-9_-]{16,}/.test(location.hash)) location.reload(); });
  }

  const never = () => new Promise(() => {});
  if (!key) { pairing(); window.api = { isDesktop: false, isWeb: true, getData: never }; Object.keys(EVENTS).forEach(k => { window.api[k] = () => () => {}; }); return; }
  connectEvents();

  const api = { isDesktop: false, isWeb: true };
  Object.keys(CALLS).forEach(k => { api[k] = (...args) => call(CALLS[k], ...args); });
  Object.keys(EVENTS).forEach(k => { api[k] = on(EVENTS[k]); });
  api.getData = async () => {
    const d = await call('data:get');
    d.app = Object.assign({}, d.app, { web: true, dataPath: 'počítač s Filamentárom' });
    return d;
  };
  Object.assign(api, {
    replaceData: async () => { throw new Error(ONLY_PC); },
    chooseWatchFolder: async () => null,
    clearWatchFolder: async () => false,
    cloudLogin: async () => ({ ok: false, message: 'Do Bambu účtu sa prihlás vo Filamentári v počítači. Heslo sa cez sieť neposiela.' }),
    cloudCode: async () => ({ ok: false, message: ONLY_PC }),
    cloudTfa: async () => ({ ok: false, message: ONLY_PC }),
    cloudToken: async () => ({ ok: false, message: ONLY_PC }),
    cloudWeb: async () => ({ ok: false, message: ONLY_PC }),
    cloudLogout: async () => ({ ok: false, message: ONLY_PC }),
    saveFile: async ({ defaultName, content, encoding }) => {
      const blob = encoding === 'base64' ? new Blob([b64ToBytes(content)]) : new Blob([content], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = defaultName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return { ok: true };
    },
    openFile: ({ filters }) => new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file';
      inp.accept = (filters || []).flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => { const f = inp.files[0]; if (!f) return resolve(null); resolve({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }); };
      inp.click();
    }),
    exportBackup: async () => {
      const d = await call('data:get');
      const data = d.data; delete data.active;
      await api.saveFile({ defaultName: `filamentar-zaloha-${new Date().toISOString().slice(0, 10)}.json`, content: JSON.stringify(data, null, 1) });
      return { ok: true };
    },
    openExternal: async url => { if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); return true; },
    openDataFolder: async () => false,
    notify: async (title, body) => { emit('app:toast', [{ title, body }]); return true; },
    updateStatus: async () => ({ state: 'web' }),
    updateCheck: async () => ({ state: 'web' }),
    updateInstall: async () => false,
    updateSetToken: async () => ({ state: 'web' }),
    webStatus: async () => null,
    webSet: async () => null,
    webNewKey: async () => null
  });
  api._web = { CALLS, EVENTS, forget: () => pairing('Tablet je odpojený. Pre nové spárovanie naskenuj QR kód.') };
  window.api = api;
})();
