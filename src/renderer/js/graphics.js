/* Filamentár – ikony, ilustrácia tlačiarne, cievky a jednoduché grafy (SVG) */
(function () {
  const FM = window.FM;
  const U = FM.util;
  const ic = (d, extra) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra || ''}>${d}</svg>`;

  FM.icons = {
    dashboard: ic('<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.5"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/>'),
    calc: ic('<rect x="4.5" y="2.5" width="15" height="19" rx="2"/><path d="M8 6.5h8"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5v3.5M8 18h.01M12 18h.01"/>'),
    spool: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.6"/><path d="M21 12h1.5"/>'),
    printer: ic('<rect x="3.5" y="3" width="17" height="18" rx="2"/><path d="M3.5 7h17"/><path d="M7 11h10"/><path d="M11 11v2.2l1 1.3 1-1.3V11"/><path d="M8 18h8"/>'),
    history: ic('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 7.5V12l3 2"/>'),
    settings: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    list: ic('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
    up: ic('<path d="M6 15l6-6 6 6"/>'),
    back: ic('<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>'),
    down: ic('<path d="M6 9l6 6 6-6"/>'),
    grip: ic('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
    phone: ic('<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'),
    book: ic('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><circle cx="10" cy="10" r="2.2"/><circle cx="15" cy="10" r="2.2"/>'),
    user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 20.5a8 8 0 0 1 16 0"/>'),
    cloud: ic('<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.7 4.7 0 0 0 7 18.5z"/>'),
    plus: ic('<path d="M12 5v14M5 12h14"/>'),
    x: ic('<path d="M6 6l12 12M18 6L6 18"/>'),
    edit: ic('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
    trash: ic('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>'),
    scale: ic('<path d="M5 20h14l-1.5-9h-11z"/><circle cx="12" cy="6.5" r="2.5"/><path d="M12 9v2"/>'),
    heat: ic('<path d="M8 4c-1.5 2 1.5 3.5 0 6M12 4c-1.5 2 1.5 3.5 0 6M16 4c-1.5 2 1.5 3.5 0 6"/><rect x="4" y="13" width="16" height="7" rx="2"/>'),
    copy: ic('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    cart: ic('<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.4 11.5h11l2-8H7"/>'),
    upload: ic('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
    download: ic('<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
    file: ic('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14l2 2 4-4"/>'),
    play: ic('<path d="M7 4.5v15l12-7.5z"/>'),
    pause: ic('<path d="M8 5v14M16 5v14"/>'),
    stop: ic('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
    bulb: ic('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
    camera: ic('<path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>'),
    refresh: ic('<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 20v-4h-4"/>'),
    warn: ic('<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.5h.01"/>'),
    check: ic('<path d="M5 12.5l4.5 4.5L19 7"/>'),
    link: ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    search: ic('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    chevron: ic('<path d="M9 6l6 6-6 6"/>'),
    tag: ic('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.4"/>'),
    bolt: ic('<path d="M13 2.5L4.5 13.5H12l-1 8 8.5-11H12z"/>'),
    clock: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    cube: ic('<path d="M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9z"/><path d="M3.5 7.5 12 12.2l8.5-4.7"/><path d="M12 12.2v9"/>'),
    box: ic('<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>'),
    // Sklad doplnkov – ikony kategórií
    magnet: ic('<path d="M6 3.5v8.5a6 6 0 0 0 12 0V3.5h-4V12a2 2 0 0 1-4 0V3.5z"/><path d="M6 7.5h4M14 7.5h4"/>'),
    glue: ic('<path d="M9.5 2.5h5v3h-5z"/><path d="M8 5.5h8l-1 15.5H9z"/><path d="M10 11h4"/>'),
    bulb: ic('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.7 1 2.5h6c0-.8.2-1.7 1-2.5A6 6 0 0 0 12 3z"/>'),
    plug: ic('<path d="M9 3v5M15 3v5"/><path d="M7 8h10v3a5 5 0 0 1-10 0z"/><path d="M12 16v5"/>'),
    screw: ic('<path d="M7 4h10l-2 4H9z"/><path d="M10 8v12h4V8"/><path d="M10 12h4M10 16h4"/>'),
    ring: ic('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/>'),
    external: ic('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
    plug: ic('<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>'),
    wifi: ic('<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M6 12.5a9 9 0 0 1 12 0"/><path d="M9.5 16a4 4 0 0 1 5 0"/><path d="M12 19.5h.01"/>'),
    folder: ic('<path d="M3 6a1 1 0 0 1 1-1h5l2 2.5h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    print: ic('<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>'),
    moon: ic('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'),
    sun: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>')
  };

  // ---------- Cievka ----------
  /** Cievka so zostatkom filamentu: plocha návinu zodpovedá zostávajúcej hmotnosti. */
  FM.spoolSvg = (hex, fraction, opts) => {
    opts = opts || {};
    const f = Math.max(0, Math.min(1, Number(fraction) || 0));
    const r0 = 15, rMax = 43;
    const R = Math.sqrt(r0 * r0 + f * (rMax * rMax - r0 * r0));
    let col = hex || '#999999';
    let defs = '';
    if (opts.colors && opts.colors.length > 1) {
      const gid = 'spg' + Math.random().toString(36).slice(2, 9);
      const n = opts.colors.length;
      defs = `<defs><radialGradient id="${gid}" cx="50" cy="50" r="${R.toFixed(2)}" gradientUnits="userSpaceOnUse">${opts.colors.map((c, i) => `<stop offset="${(r0 / R + (1 - r0 / R) * i / (n - 1)).toFixed(3)}" stop-color="${c}"/>`).join('')}</radialGradient></defs>`;
      col = `url(#${gid})`;
    }
    const light = !defs && U.luma(col) > 0.85;
    const winds = [];
    for (let r = r0 + 3; r < R - 1; r += 3.2) winds.push(`<circle class="wind" cx="50" cy="50" r="${r.toFixed(1)}"/>`);
    return `<svg class="spool-svg" viewBox="0 0 100 100" aria-hidden="true">${defs}
      <circle cx="50" cy="50" r="47" fill="var(--panel-2)"/>
      ${f > 0 ? `<circle cx="50" cy="50" r="${R.toFixed(2)}" fill="${col}" ${light ? 'stroke="var(--line-strong)" stroke-width="1"' : ''}/>${winds.join('')}` : ''}
      <circle class="flange" cx="50" cy="50" r="46.5"/>
      <circle class="hub" cx="50" cy="50" r="${r0}"/>
      <circle cx="50" cy="50" r="6" fill="var(--panel)" stroke="var(--line-strong)" stroke-width="1.5"/>
      ${opts.rfid ? '<path d="M44 38a8 8 0 0 1 12 0M46.5 41a4.5 4.5 0 0 1 7 0" stroke="var(--ink-3)" stroke-width="1.6" fill="none" stroke-linecap="round"/>' : ''}
    </svg>`;
  };

  // ---------- Tlačiareň ----------
  const objPath = (cx, baseY, w, h) => {
    // jednoduchá „váza“: širšia päta, pás, rozšírenie hore
    const hw = w / 2;
    return `M${cx - hw} ${baseY} L${cx - hw * 0.92} ${baseY - h * 0.18} C${cx - hw * 0.55} ${baseY - h * 0.45} ${cx - hw * 0.55} ${baseY - h * 0.62} ${cx - hw * 0.8} ${baseY - h} L${cx + hw * 0.8} ${baseY - h} C${cx + hw * 0.55} ${baseY - h * 0.62} ${cx + hw * 0.55} ${baseY - h * 0.45} ${cx + hw * 0.92} ${baseY - h * 0.18} L${cx + hw} ${baseY} Z`;
  };

  // Tmavá dielňa: ilustrácia je vždy na tmavom pozadí (svietiace obrysy, svetlo v komore, žiara trysky)
  const DK = { line: '#7c9cff', box: '#1c2430', body: '#151b24', deep: '#10151d', edge: '#2c3747', plate: '#3a4557', heat: '#ff8a3d', screen: '#24345e' };

  /** Jedna cievka (slot AMS alebo externá cievka na držiaku). */
  function spoolDisk(cx, cy, t, active) {
    if (!t || t.empty) return `<circle class="slot-empty" cx="${cx}" cy="${cy}" r="13"/>`;
    if (t.unknown) return `<circle class="slot" cx="${cx}" cy="${cy}" r="13"/><text class="slot-q" x="${cx}" y="${cy + 4}">?</text>`;
    const frac = t.remain >= 0 ? t.remain / 100 : 0.75;
    const rr = 4 + 9 * Math.sqrt(frac);
    let s = `<circle class="slot" cx="${cx}" cy="${cy}" r="13"/>`;
    // tmavý filament (čierny, tmavosivý) dostane svetlý okraj, aby nezanikol na tmavom pozadí
    s += `<circle cx="${cx}" cy="${cy}" r="${rr.toFixed(1)}" fill="${t.color || '#aaaaaa'}"${U.luma(t.color || '#aaa') < 0.2 ? ' stroke="rgba(255,255,255,.3)" stroke-width="1"' : ''}/>`;
    if (active) {
      const k = Math.max(1.5, Math.min(5, rr - 4));
      s += `<circle class="act-ring" cx="${cx}" cy="${cy}" r="14.6"/>`;
      // aktívna cievka sa pri tlači točí
      s += `<g class="spin" style="transform-origin:${cx}px ${cy}px"><path d="M${cx} ${cy - 3.2}v-${k.toFixed(1)}M${(cx + 2.8).toFixed(2)} ${cy + 1.6}l${(k * 0.87).toFixed(2)} ${(k * 0.5).toFixed(2)}M${(cx - 2.8).toFixed(2)} ${cy + 1.6}l-${(k * 0.87).toFixed(2)} ${(k * 0.5).toFixed(2)}" stroke="${U.luma(t.color || '#aaa') > 0.6 ? '#6f7b8d' : 'rgba(255,255,255,.55)'}" stroke-width="1.4" stroke-linecap="round"/></g>`;
    }
    return s + `<circle class="hub" cx="${cx}" cy="${cy}" r="3"/>`;
  }

  function amsRow(trays, x, y, w, trayNow) {
    const n = 4, gap = 6;
    const cw = (w - gap * (n + 1)) / n;
    let s = `<rect class="ams-box" x="${x}" y="${y}" width="${w}" height="34" rx="6"/>`;
    for (let i = 0; i < n; i++) {
      const t = trays[i] || { empty: true };
      const cx = +(x + gap + i * (cw + gap) + cw / 2).toFixed(2), cy = y + 17;
      const active = !t.empty && trayNow !== null && trayNow !== undefined && String(t.global) === String(trayNow);
      s += spoolDisk(cx, cy, t, active);
    }
    return s;
  }

  /** Zásobník nástrojov pri tlačiarňach s výmenou nástrojov (P3C, H3C) – farby podľa filamentov v AMS. */
  function toolDock(n, X0, W, top, st) {
    const colors = [];
    (st.ams || []).forEach(u => (u.trays || []).forEach(t => colors.push(t.empty ? null : t.color)));
    const span = W - 64;
    const tw = Math.min(15, span / n - 4);
    const gap = n > 1 ? (span - n * tw) / (n - 1) : 0;
    let out = '';
    for (let i = 0; i < n; i++) {
      const x = X0 + 32 + i * (tw + gap);
      const c = colors[i];
      out += `<rect x="${x.toFixed(1)}" y="${top + 15}" width="${tw.toFixed(1)}" height="12" rx="2.5" fill="${c || DK.edge}" stroke="${DK.line}" stroke-width="1"/>`;
    }
    return out;
  }

  /** Výtlačok: plná farba filamentu so žiarou, orezaný podľa priebehu. */
  const objShape = (d, color, clip) => {
    const dark = U.luma(color) < 0.2; // tmavý výtlačok: svetlá žiara a obrys
    return `<g clip-path="url(#${clip})"><path class="obj-glow" d="${d}" stroke="${dark ? '#9aa6b8' : color}"/><path d="${d}" fill="${color}"/><path class="obj-outline ${dark ? 'light' : ''}" d="${d}"/></g>`;
  };

  /**
   * Výtlačok vo farbách po vrstvách: každý pás (od – do, podiel výšky) orezaný na svoju výšku.
   * Spodný pás siaha až po podložku (aj keď sa aplikácia pripojila až počas tlače).
   */
  const objFill = (d, color, bands, bedY, maxH, objH, id) => {
    if (!bands || !bands.length || (bands.length === 1 && bands[0].color === color)) return objShape(d, color, id);
    const visTop = bedY - objH;
    let defs = '', out = '';
    bands.forEach((b, i) => {
      const from = i === 0 ? 0 : Math.max(0, Math.min(1, Number(b.from) || 0));
      const to = i + 1 < bands.length ? Math.max(from, Math.min(1, Number(bands[i + 1].from) || 0)) : 1;
      const top = Math.max(bedY - maxH * to, visTop);
      const bot = bedY - maxH * from + (i === 0 ? 1 : 0.4);
      if (bot - top <= 0.05) return;
      const cid = `${id}b${i}`;
      defs += `<clipPath id="${cid}"><rect x="0" y="${top.toFixed(2)}" width="240" height="${(bot - top).toFixed(2)}"/></clipPath>`;
      out += objShape(d, b.color || color, cid);
    });
    return `<defs>${defs}</defs>${out}`;
  };

  /**
   * Ilustrácia tlačiarne – „tmavá dielňa“.
   * @param model  názov modelu (určuje tvar)
   * @param st     { gcodeState, percent, layer, totalLayers, nozzle, light, ams, trayNow, color }
   */
  FM.printerSvg = (model, st, opts) => {
    opts = opts || {};
    st = st || {};
    const prof = FM.models.modelProfile(model);
    const state = st.gcodeState || 'IDLE';
    const running = state === 'RUNNING' || state === 'PREPARE';
    const paused = state === 'PAUSE';
    const failed = state === 'FAILED';
    const progress = st.totalLayers > 0 ? st.layer / st.totalLayers : (U.n(st.percent) / 100);
    const showObj = ['RUNNING', 'PAUSE', 'FINISH', 'FAILED', 'PREPARE'].includes(state) || opts.demoObject;
    const p = Math.max(0, Math.min(1, showObj ? (state === 'FINISH' ? 1 : progress) : 0));
    const color = st.color || '#2fa84f';
    const hot = st.nozzle && st.nozzle.cur > 60;
    const cls = ['printer-svg', running ? 'running' : '', paused ? 'running paused' : '', failed ? 'failed' : '', st.light === 'on' ? 'light-on' : ''].join(' ');
    const trays = [];
    const ams = (st.ams || [])[0];
    if (ams) ams.trays.forEach(t => trays.push(Object.assign({ global: Number(ams.id) * 4 + Number(t.id) }, t)));
    const vtLoaded = st.vt && !st.vt.empty ? st.vt : null;
    // AMS podľa toho, čo hlási tlačiareň; keď nehlási žiadne AMS, ale externú cievku, platí cievka (aj keď je v úprave tlačiarne AMS)
    const hasAms = opts.ams !== false && (ams || (opts.amsType && opts.amsType !== 'none' && !vtLoaded));
    // tlačiareň bez AMS s externou cievkou na držiaku (napr. A1 mini): cievka vo farbe filamentu nad tlačiarňou
    const ext = !hasAms && opts.ams !== false ? vtLoaded : null;
    const extActive = !!ext && (running || paused);
    const top = hasAms ? 44 : ext ? 34 : 4;
    const id = 'c' + Math.random().toString(36).slice(2, 8);
    const head = (x, y, w, h, tipY, dual) => `
        <ellipse class="glow" cx="${dual ? 110 : 120}" cy="${tipY + 1}" rx="9" ry="3.5"/>
        <rect class="head" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>
        <circle class="led" cx="${x + w / 2}" cy="${y + Math.min(12, h / 2)}" r="2.4"/>
        ${dual
          ? `<path class="nozzle ${hot ? 'hot' : ''}" d="M106 ${tipY - 6}h8l-2.5 5h-3z"/><path class="nozzle" d="M126 ${tipY - 6}h8l-2.5 5h-3z"/>`
          : `<path class="nozzle ${hot ? 'hot' : ''}" d="M116 ${tipY - 6}h8l-2.5 5h-3z"/>`}`;

    if (prof.kind === 'open') {
      // Posuvná podložka (A1, A1 mini, A2L): gantry ide v Z hore, hlava v X
      const mini = prof.size === 'mini';
      const baseY = top + 178, bedY = baseY - 14;
      const maxH = mini ? 70 : 84;
      const objH = maxH * p;
      const nozzleTipY = bedY - objH - 2;
      const gantryY = nozzleTipY - 24;
      const leftX = mini ? 40 : 30, rightX = mini ? 196 : 210;
      return `<svg class="${cls}" viewBox="0 0 240 ${top + 206}" role="img" aria-label="Tlačiareň ${U.esc(model)}">
        <defs><clipPath id="${id}"><rect x="0" y="${bedY - objH}" width="240" height="${objH + 1}"/></clipPath></defs>
        ${hasAms ? amsRow(trays, 40, 4, 160, st.trayNow) : ''}
        ${ext ? `<path class="thin" d="M${leftX + 2} ${top - 2}V${top + 4}"/>${spoolDisk(leftX + 2, top - 16, ext, extActive)}` : ''}
        <rect class="frame" x="${leftX - 12}" y="${baseY}" width="${rightX - leftX + 24}" height="22" rx="6"/>
        <rect class="screen" x="${rightX - 30}" y="${baseY + 6}" width="26" height="10" rx="2"/>
        <rect class="frame" x="${leftX - 4}" y="${top + 4}" width="12" height="${baseY - top - 4}" rx="3"/>
        ${mini ? '' : `<rect class="frame" x="${rightX - 8}" y="${top + 4}" width="12" height="${baseY - top - 4}" rx="3"/>`}
        <rect x="46" y="${bedY}" width="148" height="7" rx="2" class="plate"/>
        <path class="thin" d="M60 ${bedY + 7}v7M180 ${bedY + 7}v7"/>
        ${objH > 0.5 ? objFill(objPath(120, bedY, 50, maxH), color, st.bands, bedY, maxH, objH, id) : ''}
        <g class="gantry">
          <rect class="frame" x="${leftX}" y="${gantryY}" width="${(mini ? rightX - 10 : rightX) - leftX}" height="9" rx="2"/>
          <g class="toolhead">${head(104, gantryY - 6, 32, 26, gantryY + 26, false)}</g>
        </g>
      </svg>`;
    }

    // Uzavretá CoreXY (P1, P2, X1, X2D, H2): podložka klesá v Z, hlava sa hýbe v X/Y
    const big = !!prof.big;
    const W = big ? 220 : 200, X0 = (240 - W) / 2;
    const H = 206;
    const nozzleTipY = top + 62;
    const maxH = 78;
    const objH = maxH * p;
    const bedY = nozzleTipY + objH + 2;
    const dual = prof.kind === 'dual';
    const openTop = prof.open;
    const gid = id + 'g';
    return `<svg class="${cls}" viewBox="0 0 240 ${top + H + 4}" role="img" aria-label="Tlačiareň ${U.esc(model)}">
      <defs><clipPath id="${id}"><rect x="0" y="${bedY - objH}" width="240" height="${objH + 1}"/></clipPath>
        <radialGradient id="${gid}" cx="120" cy="${top + 22}" r="${W * 0.6}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd27a" stop-opacity=".34"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient></defs>
      ${hasAms ? amsRow(trays, X0 + 18, 4, W - 36, st.trayNow) : ''}
      ${ext ? `<path class="thin" d="M${X0 + W - 30} ${top - 2}V${top}"/>${spoolDisk(X0 + W - 30, top - 16, ext, extActive)}` : ''}
      <rect class="frame" x="${X0}" y="${top}" width="${W}" height="${H}" rx="9"/>
      ${openTop ? '' : `<path class="thin" d="M${X0 + 6} ${top + 12}h${W - 12}"/>`}
      <rect class="glass" x="${X0 + 12}" y="${top + 20}" width="${W - 24}" height="${H - 52}" rx="5"/>
      <rect class="lit" x="${X0 + 12}" y="${top + 20}" width="${W - 24}" height="${H - 52}" rx="5" fill="url(#${gid})"/>
      <path class="thin" d="M${X0 + 26} ${top + 26}V${top + H - 36}M${X0 + W - 26} ${top + 26}V${top + H - 36}"/>
      <path class="line" d="M${X0 + 20} ${top + 34}h${W - 40}"/>
      ${prof.tools ? toolDock(prof.tools, X0, W, top, st) : ''}
      <rect x="${X0 + 36}" y="${bedY}" width="${W - 72}" height="6" rx="2" class="plate"/>
      <path class="thin" d="M${X0 + 50} ${bedY + 6}V${top + H - 36}M${X0 + W - 50} ${bedY + 6}V${top + H - 36}"/>
      ${objH > 0.5 ? objFill(objPath(120, bedY, big ? 58 : 52, maxH), color, st.bands, bedY, maxH, objH, id) : ''}
      <g class="toolhead">${head(dual ? 98 : 104, top + 28, dual ? 44 : 32, nozzleTipY - top - 34, nozzleTipY, dual)}</g>
      <rect class="frame" x="${X0 + 8}" y="${top + H - 26}" width="${W - 16}" height="18" rx="4" style="stroke-width:1.2"/>
      <rect class="screen" x="${X0 + W - 56}" y="${top + H - 22}" width="40" height="10" rx="2"/>
    </svg>`;
  };

  // ---------- Grafy ----------
  FM.charts = {};
  /** Vodorovný segmentový pruh + legenda s hodnotami (zároveň slúži ako tabuľka). */
  FM.charts.breakdown = (items, opts) => {
    opts = opts || {};
    const total = items.reduce((a, i) => a + Math.max(0, i.value), 0);
    const visible = items.filter(i => i.value > 0.004);
    const slot = k => ({ material: 1, energy: 2, machine: 3, labor: 4, extras: 5, failure: 6 }[k] || 1);
    return `<div class="segbar" role="img" aria-label="Rozdelenie nákladov">${visible.map(i => `<i style="width:${(i.value / total * 100).toFixed(2)}%;background:var(--series-${slot(i.key)})" title="${U.esc(i.label)}: ${U.money(i.value)}"></i>`).join('')}</div>
      <div class="legend">${items.filter(i => i.value > 0.004 || opts.showZero).map(i => `<span class="sw" style="background:var(--series-${slot(i.key)})"></span><span>${U.esc(i.label)}</span><span class="pct">${total > 0 ? Math.round(i.value / total * 100) : 0} %</span><span class="val">${U.money(i.value)}</span>`).join('')}</div>`;
  };

  /** Stĺpcový graf (jedna séria) s popisom pri prejdení myšou. */
  FM.charts.bars = (data, opts) => {
    opts = opts || {};
    const w = 560, h = opts.height || 200, padL = 46, padB = 24, padT = 10;
    const raw = Math.max(0, ...data.map(d => Number(d.value) || 0));
    const max = raw > 0 ? raw : 4; // bez dát os 0 – 4, nie čiary nad grafom
    const step = Math.max(opts.minStep === undefined ? 1 : opts.minStep, niceStep(max / 4)); // popisy osi sa nezopakujú
    const top = Math.ceil(max / step) * step;
    const bw = (w - padL) / data.length;
    const barW = Math.min(36, bw * 0.6);
    let grid = '';
    for (let v = 0; v <= top * (1 + 1e-9); v += step) {
      const y = padT + (h - padT - padB) * (1 - v / top);
      grid += `<line class="gridline" x1="${padL}" x2="${w}" y1="${y}" y2="${y}"/><text class="axis" x="${padL - 8}" y="${y + 4}" text-anchor="end">${U.esc(opts.fmtAxis ? opts.fmtAxis(v) : U.fmt(v))}</text>`;
    }
    const bars = data.map((d, i) => {
      const x = padL + i * bw + (bw - barW) / 2;
      const bh = (h - padT - padB) * (d.value / top);
      const y = h - padB - bh;
      const r = Math.min(4, bh / 2, barW / 2);
      const path = bh > 0.5 ? `M${x} ${h - padB} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + barW - r} Q${x + barW} ${y} ${x + barW} ${y + r} V${h - padB} Z` : '';
      return `<path class="bar" d="${path}" data-i="${i}"/>
        <rect class="hit" x="${padL + i * bw}" y="${padT}" width="${bw}" height="${h - padT}" data-i="${i}"/>
        <text class="axis" x="${x + barW / 2}" y="${h - 6}" text-anchor="middle">${U.esc(d.label)}</text>`;
    }).join('');
    const id = 'ch' + Math.random().toString(36).slice(2, 8);
    setTimeout(() => {
      const root = document.getElementById(id);
      if (!root) return;
      const tip = root.querySelector('.tooltip');
      root.querySelectorAll('.hit').forEach(el => {
        el.addEventListener('mouseenter', () => {
          const i = Number(el.dataset.i); const d = data[i];
          root.querySelectorAll('.bar').forEach(b => b.classList.toggle('dim', b.dataset.i !== el.dataset.i));
          tip.innerHTML = `<b>${U.esc(d.title || d.label)}</b><br>${U.esc(opts.fmt ? opts.fmt(d.value) : d.value)}${d.extra ? '<br>' + U.esc(d.extra) : ''}`;
          const svg = root.querySelector('svg').getBoundingClientRect();
          const scale = svg.width / w;
          const bh = (h - padT - padB) * (d.value / top);
          tip.style.left = ((padL + i * bw + bw / 2) * scale) + 'px';
          tip.style.top = ((h - padB - bh) * scale) + 'px';
          tip.classList.remove('hidden');
        });
        el.addEventListener('mouseleave', () => { tip.classList.add('hidden'); root.querySelectorAll('.bar').forEach(b => b.classList.remove('dim')); });
      });
    }, 0);
    return `<div class="chart" id="${id}"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${U.esc(opts.label || 'Graf')}">${grid}<line class="gridline" x1="${padL}" x2="${w}" y1="${h - padB}" y2="${h - padB}" style="stroke:var(--line-strong)"/>${bars}</svg><div class="tooltip hidden"></div></div>`;
  };

  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  /** Vodorovné pruhy s priamymi popismi. */
  FM.charts.hbars = (data, opts) => {
    opts = opts || {};
    const max = Math.max(1e-9, ...data.map(d => d.value));
    return `<div class="hbars">${data.map(d => `<div class="hbar"><span class="row" style="gap:6px">${d.color ? `<span class="dot" style="background:${d.color}"></span>` : ''}${U.esc(d.label)}</span><div class="track"><div class="fill" style="width:${(d.value / max * 100).toFixed(1)}%"></div></div><span class="v">${U.esc(opts.fmt ? opts.fmt(d.value) : d.value)}</span></div>`).join('')}</div>`;
  };

  /** Logo Filamentára: čierny štvorec, biele F a oranžový pásik, ktorý sa do strán stráca do čiernej. */
  FM.logoSvg = (size) => {
    const id = 'lg' + Math.random().toString(36).slice(2, 7);
    return `<svg width="${size || 40}" height="${size || 40}" viewBox="0 0 1024 1024" aria-hidden="true">
    <defs>
      <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#161617"/><stop offset="1" stop-color="#050505"/></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0.12" stop-color="#ff730f" stop-opacity="0"/><stop offset="0.32" stop-color="#ff730f" stop-opacity=".75"/><stop offset="0.5" stop-color="#ff730f"/><stop offset="0.68" stop-color="#ff730f" stop-opacity=".75"/><stop offset="0.88" stop-color="#ff730f" stop-opacity="0"/></linearGradient>
      <filter id="${id}g" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="22"/></filter>
      <clipPath id="${id}c"><rect x="64" y="64" width="896" height="896" rx="210"/></clipPath>
    </defs>
    <rect x="64" y="64" width="896" height="896" rx="210" fill="url(#${id}b)"/>
    <g clip-path="url(#${id}c)">
      <rect x="64" y="808" width="896" height="40" fill="url(#${id}s)" filter="url(#${id}g)" opacity=".55"/>
      <rect x="64" y="812" width="896" height="32" rx="16" fill="url(#${id}s)"/>
    </g>
    <g fill="#fff"><rect x="372" y="236" width="118" height="464" rx="18"/><rect x="372" y="236" width="300" height="118" rx="18"/><rect x="372" y="448" width="240" height="109" rx="18"/></g>
  </svg>`;
  };
})();
