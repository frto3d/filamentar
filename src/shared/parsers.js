/*
 * Filamentár – čítanie narezaných súborov (.gcode.3mf z Bambu Studia / Orca Slicera a .gcode).
 * V Node sa použije balík jszip, v okne aplikácie globálny JSZip.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('jszip'));
  else { root.FM = root.FM || {}; root.FM.parsers = factory(root.JSZip); }
})(typeof self !== 'undefined' ? self : this, function (JSZip) {
  const toNum = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

  function attr(tag, name) {
    const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"'));
    return m ? m[1] : null;
  }

  function parseDuration(str) {
    if (!str) return 0;
    let s = 0, matched = false;
    const re = /(\d+(?:\.\d+)?)\s*([dhms])/gi;
    let m;
    while ((m = re.exec(str))) {
      matched = true;
      const v = parseFloat(m[1]);
      s += m[2].toLowerCase() === 'd' ? v * 86400 : m[2].toLowerCase() === 'h' ? v * 3600 : m[2].toLowerCase() === 'm' ? v * 60 : v;
    }
    if (!matched && /^\d+(\.\d+)?$/.test(String(str).trim())) s = parseFloat(str);
    return Math.round(s);
  }

  function normColor(c) {
    if (!c) return '#999999';
    let h = String(c).trim().replace(/^#/, '');
    if (h.length === 8) h = h.slice(0, 6);
    if (!/^[0-9a-f]{6}$/i.test(h)) return '#999999';
    return '#' + h.toUpperCase();
  }

  function parseSliceInfo(xml) {
    const plates = [];
    const plateRe = /<plate>([\s\S]*?)<\/plate>/g;
    let pm;
    while ((pm = plateRe.exec(xml))) {
      const body = pm[1];
      const meta = {};
      (body.match(/<metadata\s[^>]*\/>/g) || []).forEach(t => { const k = attr(t, 'key'); if (k) meta[k] = attr(t, 'value'); });
      const filaments = (body.match(/<filament\s[^>]*\/>/g) || []).map(t => ({
        id: toNum(attr(t, 'id')),
        type: attr(t, 'type') || 'PLA',
        color: normColor(attr(t, 'color')),
        usedM: toNum(attr(t, 'used_m')),
        usedG: toNum(attr(t, 'used_g')),
        profile: attr(t, 'tray_info_idx') || ''
      }));
      const objects = (body.match(/<object\s[^>]*\/>/g) || []).map(t => attr(t, 'name')).filter(Boolean);
      const warnings = (body.match(/<warning\s[^>]*\/>/g) || []).map(t => attr(t, 'msg')).filter(Boolean);
      plates.push({
        index: toNum(meta.index) || plates.length + 1,
        timeS: Math.round(toNum(meta.prediction)),
        weightG: toNum(meta.weight) || filaments.reduce((a, f) => a + f.usedG, 0),
        printerModel: meta.printer_model_id || '',
        nozzle: meta.nozzle_diameters || '',
        supportUsed: meta.support_used === 'true',
        filaments, objects, warnings
      });
    }
    const ver = xml.match(/X-BBL-Client-Version"\s+value="([^"]+)"/);
    return { plates, slicerVersion: ver ? ver[1] : '' };
  }

  // Najviac toľkoto sa z jedného 3MF rozbalí – malý súbor môže po rozbalení zaplniť celú pamäť.
  const MAX_ENTRY = 512 * 1024 * 1024, MAX_TOTAL = 1024 * 1024 * 1024, MAX_FILES = 20000;
  /**
   * Rozbalí jednu položku po častiach a zastaví sa pri strope (udávanej veľkosti v ZIP sa neverí).
   * @param type 'string' | 'uint8array'
   * @param o.limit strop na položku; o.head = stačí začiatok s toľkými bajtmi
   */
  function readEntry(entry, type, budget, o) {
    o = o || {};
    const limit = Math.min(o.limit || MAX_ENTRY, budget.left);
    return new Promise((resolve, reject) => {
      const parts = []; let size = 0, done = false;
      const stream = entry.internalStream('uint8array');
      const finish = () => {
        if (done) return; done = true;
        budget.left -= size;
        const all = new Uint8Array(size); let at = 0;
        parts.forEach(p => { all.set(p, at); at += p.length; });
        resolve(type === 'string' ? new TextDecoder().decode(all) : all);
      };
      stream.on('data', chunk => {
        if (done) return;
        size += chunk.length; parts.push(chunk);
        if (o.head && size >= o.head) { stream.pause(); finish(); return; }
        if (size > limit) { done = true; parts.length = 0; stream.pause(); reject(new Error('Súbor 3MF je po rozbalení priveľký.')); }
      });
      stream.on('error', e => { if (!done) { done = true; reject(e); } });
      stream.on('end', finish);
      stream.resume();
    });
  }

  /**
   * @param data ArrayBuffer | Uint8Array | Buffer
   * @returns {Promise<{kind, sliced, plates, projectName, slicer, message}>}
   */
  async function parse3mf(data, opts) {
    opts = opts || {};
    const zip = await JSZip.loadAsync(data);
    const files = Object.keys(zip.files);
    if (files.length > MAX_FILES) throw new Error('Súbor 3MF obsahuje priveľa položiek.');
    const budget = { left: MAX_TOTAL };
    const load = (name, type, o) => readEntry(zip.file(name), type, budget, o);
    const find = name => files.find(f => f.toLowerCase() === name.toLowerCase());
    const out = { kind: '3mf', sliced: false, plates: [], slicer: '', projectName: '', message: '' };

    const modelFile = find('3D/3dmodel.model');
    if (modelFile) {
      const head = (await load(modelFile, 'string', { head: 24000 })).slice(0, 6000);
      const app = head.match(/<metadata name="Application">([^<]*)</);
      const title = head.match(/<metadata name="Title">([^<]*)</);
      out.slicer = app ? app[1] : '';
      out.projectName = title ? title[1] : '';
    }

    // výška vrstvy z nastavení tlače v Bambu Studiu (project_settings.config)
    const psFile = find('Metadata/project_settings.config');
    if (psFile) {
      try {
        const cfg = JSON.parse(await load(psFile, 'string'));
        out.layerHeight = toNum(cfg.layer_height) || 0;
        out.firstLayerHeight = toNum(cfg.initial_layer_print_height) || 0;
      } catch (e) { /* nevadí */ }
    }

    const sliceFile = find('Metadata/slice_info.config');
    if (sliceFile) {
      const info = parseSliceInfo(await load(sliceFile, 'string'));
      out.plates = info.plates.filter(p => p.timeS > 0 || p.weightG > 0);
      if (info.slicerVersion && !out.slicer) out.slicer = 'Bambu Studio ' + info.slicerVersion;
    }

    // Náhradný zdroj: hlavička G-kódu v 3MF (ak slice_info chýba alebo je prázdne)
    if (!out.plates.length) {
      const gfiles = files.filter(f => /^Metadata\/plate_\d+\.gcode$/i.test(f));
      for (const gf of gfiles) {
        const text = await load(gf, 'string');
        const g = parseGcodeText(text.slice(0, 400000), text.slice(-200000));
        if (g.timeS || g.weightG) {
          out.plates.push({ index: toNum(gf.match(/plate_(\d+)/i)[1]), timeS: g.timeS, weightG: g.weightG, filaments: g.filaments, objects: [], warnings: [] });
        }
        if (!out.layerHeight && g.layerHeight) { out.layerHeight = g.layerHeight; out.firstLayerHeight = g.firstLayerHeight; }
      }
    }

    // Spotreba po vrstvách z G-kódu (na priebežnú cenu počas tlače)
    if (opts.layers) {
      for (const p of out.plates) {
        const gf = find(`Metadata/plate_${p.index}.gcode`);
        if (gf) { try { p.layers = layerProfile(await load(gf, 'string')); } catch (e) { p.layers = null; } }
      }
    }

    // Náhľady
    for (const p of out.plates) {
      const thumbName = find(`Metadata/plate_${p.index}.png`) || find(`Metadata/top_plate_${p.index}.png`);
      if (thumbName && opts.thumbnails !== false) p.thumbnail = await load(thumbName, 'uint8array', { limit: 30 * 1024 * 1024 });
    }

    out.sliced = out.plates.length > 0;
    if (!out.sliced) {
      out.message = 'Súbor neobsahuje narezané dosky. V Bambu Studiu najprv nareže (Slice) a potom použi Súbor → Exportovať → Exportovať narezaný súbor dosky (.gcode.3mf).';
      const ps = find('Metadata/project_settings.config');
      if (ps) {
        try {
          const cfg = JSON.parse(await load(ps, 'string'));
          const types = cfg.filament_type || [];
          const cols = cfg.filament_colour || [];
          out.projectFilaments = types.map((t, i) => ({ id: i + 1, type: t, color: normColor(cols[i]) }));
        } catch (e) { /* nevadí */ }
      }
    }
    return out;
  }

  /**
   * Koľko filamentu sa minie do konca každej vrstvy, pre každý filament zvlášť.
   * Vrstvy podľa „M73 L“ (to isté číslo hlási tlačiareň), inak podľa „; CHANGE_LAYER“.
   * Výsledok { n: počet vrstiev, f: { '1': [podiel na konci vrstvy 0..n] } } – podiel 0..1 z celkovej spotreby filamentu.
   */
  function layerProfile(text) {
    const len = text.length;
    const hasM73 = text.indexOf('\nM73 L') >= 0;
    let pos = 0, tool = 0, layer = 0, abs = false, lastE = 0;
    const cur = {};
    const marks = [];
    const mark = L => { if (L > layer) { for (let i = layer + 1; i <= L; i++) marks[i] = Object.assign({}, cur); layer = L; } };
    const addE = v => { cur[tool] = (cur[tool] || 0) + v; };
    while (pos < len) {
      let end = text.indexOf('\n', pos); if (end < 0) end = len;
      const c0 = text.charCodeAt(pos);
      if (c0 === 71) { // G
        const c1 = text.charCodeAt(pos + 1), c2 = text.charCodeAt(pos + 2);
        if (c1 >= 48 && c1 <= 51 && (c2 === 32 || c2 === 13 || pos + 2 >= end)) {
          const semi = text.indexOf(';', pos); const stop = semi >= 0 && semi < end ? semi : end;
          const ei = text.indexOf('E', pos + 2);
          if (ei >= 0 && ei < stop) { const v = parseFloat(text.slice(ei + 1, Math.min(stop, ei + 16))); if (!isNaN(v)) { if (abs) { addE(v - lastE); lastE = v; } else addE(v); } }
        } else if (c1 === 57 && c2 === 50) { // G92
          const semi = text.indexOf(';', pos); const stop = semi >= 0 && semi < end ? semi : end;
          const ei = text.indexOf('E', pos + 3);
          if (ei >= 0 && ei < stop) { const v = parseFloat(text.slice(ei + 1, Math.min(stop, ei + 16))); if (!isNaN(v)) lastE = v; }
        }
      } else if (c0 === 77) { // M
        if (text.startsWith('M82', pos) && !/\d/.test(text[pos + 3] || '')) abs = true;
        else if (text.startsWith('M83', pos) && !/\d/.test(text[pos + 3] || '')) abs = false;
        else if (hasM73 && text.startsWith('M73 L', pos)) { const L = parseInt(text.slice(pos + 5, end), 10); if (L > 0) mark(L); }
      } else if (c0 === 84) { // T – výmena filamentu
        const n = parseInt(text.slice(pos + 1, end), 10);
        if (n >= 0 && n < 64) tool = n;
      } else if (c0 === 59 && !hasM73 && text.startsWith('; CHANGE_LAYER', pos)) mark(layer + 1);
      pos = end + 1;
    }
    const n = layer;
    if (!n) return null;
    const f = {};
    Object.keys(cur).forEach(t => {
      const total = cur[t];
      if (!(total > 0.5)) return;
      const arr = []; let max = 0;
      for (let L = 0; L <= n; L++) {
        const at = L < n ? (marks[L + 1] || {})[t] || 0 : total;
        max = Math.max(max, Math.min(1, Math.max(0, at / total)));
        arr.push(Math.round(max * 1000) / 1000);
      }
      f[String(Number(t) + 1)] = arr;
    });
    return Object.keys(f).length ? { n, f } : null;
  }

  function splitList(v) {
    return String(v || '').split(/[;,]/).map(s => s.trim()).filter(s => s !== '');
  }

  /** Spracuje začiatok a koniec G-kódu (stačí cca 400 kB z každej strany). */
  function parseGcodeText(head, tail) {
    const text = head + '\n' + (tail || '');
    const get = re => { const m = text.match(re); return m ? m[1].trim() : null; };
    let timeS = 0;
    const bambuTotal = get(/total estimated time:\s*([^;\n]+)/i);
    const prusa = get(/estimated printing time \(normal mode\)\s*=\s*([^\n]+)/i);
    const cura = get(/^;TIME:(\d+)/m);
    const simple = get(/;\s*(?:estimated )?print(?:ing)? time[^:=\n]*[:=]\s*([^\n]+)/i);
    if (bambuTotal) timeS = parseDuration(bambuTotal);
    else if (prusa) timeS = parseDuration(prusa);
    else if (cura) timeS = parseInt(cura, 10);
    else if (simple) timeS = parseDuration(simple);

    let grams = [];
    const bambuW = get(/total filament weight \[g\]\s*:\s*([^\n]+)/i);
    const usedG = get(/filament used \[g\]\s*=\s*([^\n]+)/i);
    const totalG = get(/total filament used \[g\]\s*=\s*([^\n]+)/i);
    if (bambuW) grams = splitList(bambuW).map(toNum);
    else if (usedG) grams = splitList(usedG).map(toNum);
    else if (totalG) grams = [toNum(totalG)];

    const layerHeight = toNum(get(/^;\s*layer_height\s*[=:]\s*([\d.]+)/m)) || 0;
    const firstLayerHeight = toNum(get(/^;\s*(?:initial_layer_print_height|first_layer_height)\s*[=:]\s*([\d.]+)/m)) || 0;
    const types = splitList(get(/^;\s*filament_type\s*=\s*([^\n]+)/m));
    const colors = splitList(get(/^;\s*(?:filament_colou?r|extruder_colou?r)\s*=\s*([^\n]+)/m));
    const densities = splitList(get(/^;\s*filament_density\s*[=:]\s*([^\n]+)/m)).map(toNum);
    const diameters = splitList(get(/^;\s*filament_diameter\s*[=:]\s*([^\n]+)/m)).map(toNum);

    if (!grams.length || grams.every(g => !g)) {
      // Cura: ;Filament used: 1.234m, 0.5m  → prepočet na gramy
      const meters = get(/^;Filament used:\s*([^\n]+)/m) || get(/filament used \[mm\]\s*=\s*([^\n]+)/i);
      if (meters) {
        const isMm = /\[mm\]/.test(text) && !/^;Filament used:/m.test(text);
        grams = splitList(meters).map((v, i) => {
          const m = toNum(v) / (isMm ? 1000 : 1);
          const d = (diameters[i] || 1.75) / 10;
          const area = Math.PI * (d / 2) * (d / 2);
          return Math.round(m * 100 * area * (densities[i] || 1.24) * 100) / 100;
        });
      }
    }

    const filaments = grams.map((g, i) => ({ id: i + 1, type: types[i] || types[0] || 'PLA', color: normColor(colors[i]), usedG: g })).filter(f => f.usedG > 0);
    const weightG = filaments.reduce((a, f) => a + f.usedG, 0);
    let slicer = '';
    const gen = get(/^;\s*(?:generated by|BambuStudio|OrcaSlicer|PrusaSlicer|Generated with)\s*([^\n]*)/im);
    if (/BambuStudio/i.test(head)) slicer = 'Bambu Studio';
    else if (/OrcaSlicer/i.test(head)) slicer = 'Orca Slicer';
    else if (/PrusaSlicer/i.test(head)) slicer = 'PrusaSlicer';
    else if (/Cura/i.test(head)) slicer = 'Cura';
    else if (gen) slicer = gen;
    return { kind: 'gcode', timeS, weightG, filaments, slicer, layerHeight, firstLayerHeight };
  }

  return { parse3mf, parseGcodeText, layerProfile, parseSliceInfo, parseDuration, normColor };
});
