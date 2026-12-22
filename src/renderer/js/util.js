/* Filamentár – pomocné funkcie okna aplikácie */
(function () {
  const FM = window.FM = window.FM || {};
  const U = FM.util = {};

  /** Názov výtlačku alebo súboru do HTML: dlhý názov s podčiarkovníkmi sa smie zalomiť za nimi. */
  U.nm = s => U.esc(s).replace(/([_\-.]+)(?=\S)/g, '$1<wbr>');
  U.esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.n = v => { const x = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v); return Number.isFinite(x) ? x : 0; };
  U.uid = () => Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-4);

  U.currency = () => (FM.state && FM.state.data && FM.state.data.settings.currency) || 'EUR';
  U.money = (v, opts) => {
    const cur = U.currency();
    const digits = opts && opts.digits !== undefined ? opts.digits : 2;
    try { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: cur, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(U.n(v)); }
    catch (e) { return U.n(v).toFixed(digits) + ' ' + cur; }
  };
  U.fmt = (v, digits) => new Intl.NumberFormat('sk-SK', { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 }).format(U.n(v));
  U.grams = g => {
    g = U.n(g);
    if (Math.abs(g) >= 1000) return U.fmt(g / 1000, 2) + ' kg';
    return U.fmt(g, g < 10 && g % 1 ? 1 : 0) + ' g';
  };
  U.duration = min => {
    min = Math.round(U.n(min));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    if (h >= 48) { const d = Math.floor(h / 24); return `${d} d ${h % 24} h`; }
    return m ? `${h} h ${m} min` : `${h} h`;
  };
  U.date = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric', year: 'numeric' }); };
  U.dateShort = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' }); };
  U.time = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' }); };
  U.dateTime = iso => `${U.date(iso)} ${U.time(iso)}`;
  U.monthName = (y, m) => new Date(y, m, 1).toLocaleDateString('sk-SK', { month: 'long', year: 'numeric' });
  U.monthShort = (y, m) => new Date(y, m, 1).toLocaleDateString('sk-SK', { month: 'short' }).replace('.', '');
  U.daysAgo = iso => {
    const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (!Number.isFinite(d)) return '';
    if (d <= 0) return 'dnes';
    if (d === 1) return 'včera';
    return `pred ${d} ${U.plural(d, 'dňom', 'dňami', 'dňami')}`;
  };
  U.plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  U.toLocalInput = iso => { const d = iso ? new Date(iso) : new Date(); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  U.today = () => new Date().toISOString().slice(0, 10);

  U.hexToRgb = h => { const n = parseInt(String(h || '#999999').replace('#', '').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  U.luma = h => { const [r, g, b] = U.hexToRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  U.textOn = h => (U.luma(h) > 0.6 ? '#111' : '#fff');
  U.shade = (h, amt) => {
    const [r, g, b] = U.hexToRgb(h);
    const f = c => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    return '#' + [f(r), f(g), f(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  };
  U.colorName = hex => {
    let best = null;
    FM.models.COLOR_PRESETS.forEach(([name, h]) => {
      const a = U.hexToRgb(hex), b = U.hexToRgb(h);
      const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
      if (!best || d < best.d) best = { name, d };
    });
    return best ? best.name : '';
  };

  U.bytesToDataUrl = (bytes, mime) => {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return `data:${mime || 'image/png'};base64,` + btoa(bin);
  };
  U.shrinkImage = (dataUrl, max) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, (max || 220) / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });

  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // ---------- Hlásenia ----------
  U.toast = (title, body, kind, action) => {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = `<div class="toast-t"><b>${U.esc(title)}</b>${body ? `<div>${U.esc(body)}</div>` : ''}${action ? `<button type="button" class="btn sm primary" data-toast="action">${U.esc(action.label)}</button>` : ''}</div>
      <button type="button" class="toast-x" data-toast="close" aria-label="Zavrieť upozornenie" title="Zavrieť">${FM.icons.x}</button>`;
    box.appendChild(el);
    const timer = setTimeout(() => hide(), action ? 15000 : kind === 'bad' ? 7000 : 4200);
    // krížik zavrie len toto okienko, ostatné ostanú
    const hide = (now) => { clearTimeout(timer); if (now) { el.remove(); return; } el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); };
    el.querySelector('[data-toast="close"]').addEventListener('click', () => hide(true));
    if (action) el.querySelector('[data-toast="action"]').addEventListener('click', () => { hide(); action.onClick(); });
  };

  // ---------- Modálne okná ----------
  U.modal = ({ title, body, actions, wide, onOpen, onClose }) => {
    const root = document.getElementById('modal-root');
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${U.esc(title)}">
      <div class="modal-head"><h2>${U.esc(title)}</h2><button class="btn ghost icon" data-x aria-label="Zavrieť">${FM.icons.x}</button></div>
      <div class="modal-body">${body || ''}</div>
      <div class="modal-foot">${(actions || []).map((a, i) => `<button class="btn ${a.kind || ''} ${a.left ? 'left' : ''}" data-a="${i}"${a.title ? ` title="${U.esc(a.title)}"` : ''}>${a.icon ? FM.icons[a.icon] : ''}${U.esc(a.label)}</button>`).join('')}</div>
    </div>`;
    root.appendChild(back);
    const el = back.querySelector('.modal');
    const close = () => { back.remove(); document.removeEventListener('keydown', key); if (onClose) onClose(); };
    const key = e => { if (e.key === 'Escape' && root.lastElementChild === back) close(); };
    document.addEventListener('keydown', key);
    back.addEventListener('mousedown', e => { if (e.target === back) back.dataset.down = '1'; });
    back.addEventListener('mouseup', e => { if (e.target === back && back.dataset.down) close(); back.dataset.down = ''; });
    el.querySelector('[data-x]').addEventListener('click', close);
    el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
      const a = actions[Number(b.dataset.a)];
      if (!a.onClick) return close();
      b.disabled = true;
      try { const r = await a.onClick(el, close); if (r !== false) close(); }
      catch (err) { U.toast('Nepodarilo sa to', err.message || String(err), 'bad'); }
      finally { b.disabled = false; }
    }));
    if (onOpen) onOpen(el, close);
    const first = el.querySelector('.modal-body input:not([type=hidden]):not([type=checkbox]), .modal-body select, .modal-body textarea');
    if (first) setTimeout(() => first.focus(), 30);
    return { el, close };
  };

  U.confirm = (text, opts) => new Promise(resolve => {
    opts = opts || {};
    let answered = false;
    U.modal({
      title: opts.title || 'Naozaj?',
      body: `<p>${U.esc(text)}</p>${opts.extra || ''}`,
      actions: [
        { label: opts.cancelLabel || 'Zrušiť', onClick: () => { answered = true; resolve(false); } },
        { label: opts.okLabel || 'Potvrdiť', kind: opts.danger ? 'danger solid' : 'primary', onClick: (el) => { answered = true; resolve(opts.extra ? el : true); } }
      ],
      onClose: () => { if (!answered) resolve(false); }
    });
  });

  /** Text chyby z hlavného procesu bez technického začiatku. */
  U.errText = e => String((e && e.message) || e || '').replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '');

  U.formData = (root) => {
    const out = {};
    U.$$('[name]', root).forEach(el => {
      const k = el.name;
      let v;
      if (el.type === 'radio' && !el.checked) return; // prepínač: platí len zvolená možnosť
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'number' || el.dataset.num !== undefined) v = el.value === '' ? '' : U.n(el.value);
      else v = el.value;
      const path = k.split('.');
      let o = out;
      path.slice(0, -1).forEach(p => { o[p] = o[p] || {}; o = o[p]; });
      o[path[path.length - 1]] = v;
    });
    return out;
  };

  U.csv = (rows) => rows.map(r => r.map(c => {
    const s = String(c === undefined || c === null ? '' : c);
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(';')).join('\r\n');

  U.copy = async text => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  };
})();
