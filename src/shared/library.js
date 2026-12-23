/*
 * Knižnica filamentov: výrobcovia, rady (materiál + variant) a farby.
 * Vstavané údaje sú v library-data.js, vlastné rady používateľa v kolekcii „library“:
 *   { id, brand, material, subtype, netWeight, tareWeight, diameter, colors: [{ name, hex, code }] }
 * Funguje v hlavnom procese (require) aj v okne aplikácie (window.FM.library).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./library-data.js'), require('./models.js'));
  else { root.FM = root.FM || {}; root.FM.library = factory(root.FM.libraryData, root.FM.models); }
})(typeof self !== 'undefined' ? self : this, function (DATA, M) {
  const norm = s => String(s || '').trim().toLowerCase();
  const hexOk = h => /^#?[0-9a-f]{6}$/i.test(String(h || ''));
  const withHash = h => '#' + String(h).replace('#', '').toUpperCase();

  function builtinColor(c) {
    const multi = Array.isArray(c[1]);
    return { name: c[0], hex: withHash(multi ? c[1][0] : c[1]), hexes: multi ? c[1].map(withHash) : null, code: c[2] || '', translucent: c[3] === 't' };
  }

  const BUILTIN = DATA.brands.map(b => ({
    name: b.n, official: !!b.o,
    lines: b.lines.map(l => ({
      brand: b.n, material: l.m, subtype: l.v || '', id: l.id || '', name: l.name || '',
      diameter: l.dia || 1.75, density: l.d || null, netWeight: l.w || 1000, tareWeight: l.t === undefined ? null : l.t,
      official: !!b.o, custom: false, colors: l.c.map(builtinColor)
    }))
  }));
  const BRAND_INDEX = new Map(BUILTIN.map(b => [norm(b.name), b]));

  function customLine(x) {
    return {
      brand: x.brand, material: x.material || 'PLA', subtype: x.subtype || '', id: '', name: '', libId: x.id,
      diameter: Number(x.diameter) || 1.75, density: null, netWeight: Number(x.netWeight) || 1000,
      tareWeight: x.tareWeight === '' || x.tareWeight === undefined || x.tareWeight === null ? null : Number(x.tareWeight),
      official: false, custom: true,
      colors: (x.colors || []).filter(c => c && c.name && hexOk(c.hex)).map(c => ({ name: c.name, hex: withHash(c.hex), hexes: null, code: c.code || '', translucent: false }))
    };
  }

  const lineKey = l => [norm(l.brand), norm(l.material), norm(l.subtype), l.diameter && Number(l.diameter) !== 1.75 ? String(l.diameter) : ''].join('|');

  /**
   * Všetci výrobcovia: Bambu Lab, potom tvoji (z cievok a vlastných radov), potom ostatní z knižnice.
   * @returns [{ name, official, builtin, own, lines }]
   */
  function brands(custom, spools) {
    const own = new Map();
    (spools || []).forEach(s => { if (s.brand && norm(s.brand) !== 'iný') own.set(norm(s.brand), s.brand); });
    (custom || []).forEach(x => { if (x.brand) own.set(norm(x.brand), x.brand); });
    const out = [];
    const seen = new Set();
    const push = (name, b) => { const k = norm(name); if (seen.has(k)) return; seen.add(k); out.push({ name: b ? b.name : name, official: !!(b && b.official), builtin: !!b, own: own.has(k), lineCount: linesFor(name, custom).length }); };
    push('Bambu Lab', BRAND_INDEX.get('bambu lab'));
    [...own.values()].sort((a, b) => a.localeCompare(b, 'sk')).forEach(n => push(n, BRAND_INDEX.get(norm(n))));
    BUILTIN.forEach(b => push(b.name, b));
    return out;
  }

  /** Rady výrobcu: vstavané aj vlastné. Vlastný rad s rovnakým materiálom a variantom doplní farby vstavaného. */
  function linesFor(brand, custom) {
    const b = BRAND_INDEX.get(norm(brand));
    const lines = b ? b.lines.map(l => Object.assign({}, l, { colors: l.colors.slice() })) : [];
    (custom || []).filter(x => norm(x.brand) === norm(brand)).forEach(x => {
      const cl = customLine(x);
      const same = lines.find(l => lineKey(l) === lineKey(cl));
      if (same) {
        const names = new Set(same.colors.map(c => norm(c.name)));
        cl.colors.forEach(c => { if (!names.has(norm(c.name))) same.colors.push(Object.assign({ own: true }, c)); });
        same.libId = x.id;
      } else lines.push(cl);
    });
    return lines;
  }

  function findLine(brand, material, subtype, custom, diameter) {
    const k = lineKey({ brand, material, subtype, diameter });
    return linesFor(brand, custom).find(l => lineKey(l) === k) || null;
  }

  /** Farba z radu podľa názvu alebo kódu. */
  function findColor(line, nameOrCode) {
    if (!line || !nameOrCode) return null;
    const q = norm(nameOrCode);
    return line.colors.find(c => norm(c.name) === q || (c.code && norm(c.code) === q)) || null;
  }

  const rgb = h => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  function colorDistance(a, b) {
    const x = rgb(a), y = rgb(b);
    const rm = (x[0] + y[0]) / 2;
    return Math.sqrt((2 + rm / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - rm) / 256) * (x[2] - y[2]) ** 2);
  }

  /** Najbližšia farba v rade (napr. podľa farby, ktorú hlási AMS). */
  function nearestColor(line, hex, maxDistance) {
    const raw = String(hex || '').replace('#', '').slice(0, 6);
    if (!line || !hexOk(raw)) return null;
    const h = withHash(raw);
    let best = null;
    line.colors.forEach(c => { const d = Math.min(...(c.hexes || [c.hex]).map(x => colorDistance(x, h))); if (!best || d < best.d) best = { c, d }; });
    return best && best.d <= (maxDistance === undefined ? 40 : maxDistance) ? best.c : null;
  }

  /**
   * Cievka z AMS → rad a farba Bambu Lab.
   * tray: { type, sub (tray_sub_brands, napr. „PLA Basic“), profile (tray_info_idx, napr. „GFA00“), color }
   */
  function matchTray(tray, custom) {
    if (!tray) return null;
    const bambu = linesFor('Bambu Lab', custom);
    let line = null;
    if (tray.profile) line = bambu.find(l => l.id && l.id === tray.profile) || null;
    if (!line && tray.sub) {
      // tray_sub_brands býva „PLA Basic“, niekedy len „Basic“ – vtedy ho doplní typ materiálu
      const subs = [tray.sub, tray.type && !norm(tray.sub).startsWith(norm(tray.type)) ? tray.type + ' ' + tray.sub : ''].filter(Boolean).map(norm);
      line = bambu.find(l => subs.includes(norm(l.name)) || subs.includes(norm(M.productName(l.material, l.subtype)))) || null;
    }
    if (!line) return null;
    return { line, color: nearestColor(line, tray.color, 12) };
  }

  /** Hľadanie farieb naprieč knižnicou podľa názvu, kódu, výrobcu alebo radu. */
  function search(query, custom, limit) {
    const words = M.fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const out = [];
    const names = new Set(BUILTIN.map(b => norm(b.name)));
    (custom || []).forEach(x => names.add(norm(x.brand)));
    for (const bn of names) {
      const brandName = (BRAND_INDEX.get(bn) || { name: (custom.find(x => norm(x.brand) === bn) || {}).brand }).name;
      for (const l of linesFor(brandName, custom)) {
        const lineText = M.fold([brandName, M.productName(l.material, l.subtype), l.name].join(' '));
        for (const c of l.colors) {
          const text = lineText + ' ' + M.fold(c.name) + ' ' + M.fold(c.code);
          if (words.every(w => text.includes(w))) {
            out.push({ line: l, color: c, exactCode: c.code && words.includes(norm(c.code)) });
            if (out.length >= (limit || 200)) return out;
          }
        }
      }
    }
    return out.sort((a, b) => (b.exactCode ? 1 : 0) - (a.exactCode ? 1 : 0));
  }

  /** Hodnoty, ktoré vybraný rad a farba doplnia do formulára cievky. */
  function presetFrom(line, color) {
    const p = { brand: line.brand, material: line.material, subtype: line.subtype, diameter: line.diameter || 1.75, netWeight: line.netWeight || 1000 };
    if (line.tareWeight !== null && line.tareWeight !== undefined) p.tareWeight = line.tareWeight;
    if (color) Object.assign(p, { colorName: color.name, colorHex: color.hex, colorCode: color.code || '', colors: color.hexes || null });
    return p;
  }

  const stats = () => ({
    brands: BUILTIN.length,
    lines: BUILTIN.reduce((a, b) => a + b.lines.length, 0),
    colors: BUILTIN.reduce((a, b) => a + b.lines.reduce((x, l) => x + l.colors.length, 0), 0)
  });

  return { brands, linesFor, findLine, findColor, nearestColor, matchTray, search, presetFrom, stats, colorDistance, lineKey };
});
