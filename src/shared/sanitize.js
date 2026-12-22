/*
 * Kontrola údajov, ktoré prichádzajú zvonka: záloha, zmeny z offline súboru a všetko, čo okno posiela na uloženie.
 * Nečakané hodnoty sa zahodia alebo nahradia bezpečnou. Volá sa v hlavnom procese pred každým zápisom.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.FM = root.FM || {}; root.FM.sanitize = mod; }
})(typeof self !== 'undefined' ? self : this, function () {
  const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
  const ID_KEYS = new Set(['id', 'tmpId', 'spoolId', 'printerId', 'supplyId', 'fromSpool', 'mainImage']);
  const HEX_KEYS = new Set(['colorHex', 'hex']);
  const ID = /^[\w.:-]{1,80}$/;
  const HEX = /^#?[0-9a-f]{3,8}$/i;
  const IMAGE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]*={0,2}$/;
  // vložený súbor (data:typ;base64,…); poznámka „Data: kúpiť magnety“ alebo „data:15,5 g“ je obyčajný text
  const DATA_URL = /^\s*data:([\w.+-]+\/[\w.+-]+)?(;[\w.+-]+(=[^;,\s]*)?)*,/i;
  const MAX_TEXT = 20000, MAX_IMAGE = 12 * 1024 * 1024, MAX_DEPTH = 14, MAX_ITEMS = 100000;

  function text(v, key) {
    if (DATA_URL.test(v)) return v.length <= MAX_IMAGE && IMAGE.test(v) ? v : '';
    if (ID_KEYS.has(key)) return ID.test(v) ? v : '';
    if (HEX_KEYS.has(key)) return !v || HEX.test(v) ? v : '#999999';
    const t = v.length > MAX_TEXT ? v.slice(0, MAX_TEXT) : v;
    return t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  }

  /** Kópia hodnoty bez nebezpečných kľúčov, neplatných identifikátorov, farieb a obrázkov. */
  function clean(v, key, depth) {
    depth = depth || 0;
    if (v === null || v === undefined || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'string') return text(v, key);
    if (typeof v !== 'object' || depth > MAX_DEPTH) return undefined;
    if (Array.isArray(v)) return v.slice(0, MAX_ITEMS).map(x => clean(x, key === 'colors' ? 'colorHex' : '', depth + 1)).filter(x => x !== undefined);
    const out = {};
    Object.keys(v).forEach(k => {
      if (BAD_KEYS.has(k) || k.length > 200) return;
      const x = clean(v[k], k, depth + 1);
      if (x !== undefined) out[k] = x;
    });
    return out;
  }

  // nastavenia, ktoré sa menia len cez systémové okno na výber súboru – zo zálohy ani z okna sa neprevezmú
  const LOCAL_SETTINGS = ['ffmpegPath', 'watchFolder'];

  /** Zmena nastavení: len známe položky. */
  function settingsPatch(patch, defaults) {
    const out = {};
    const src = clean(patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {});
    Object.keys(src).forEach(k => { if (Object.prototype.hasOwnProperty.call(defaults, k) && !LOCAL_SETTINGS.includes(k)) out[k] = src[k]; });
    return out;
  }

  const COLLECTIONS = ['printers', 'spools', 'jobs', 'shopping', 'library', 'supplies'];

  /** Záloha: len dáta aplikácie. Prihlásenie, kľúče a cesty k programom sa zo súboru nikdy neprevezmú. */
  function backup(data, defaults) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.spools)) throw new Error('Súbor nie je záloha Filamentára.');
    const out = { version: 1, settings: settingsPatch(data.settings, defaults) };
    COLLECTIONS.forEach(c => {
      out[c] = (Array.isArray(data[c]) ? data[c] : []).filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(x => clean(x)).filter(x => x.id);
    });
    const meta = clean(data.meta && typeof data.meta === 'object' ? data.meta : {});
    meta.spoolCounter = Math.max(0, Math.round(Number(meta.spoolCounter) || 0));
    out.meta = meta;
    return out;
  }

  return { clean, settingsPatch, backup, LOCAL_SETTINGS };
});
