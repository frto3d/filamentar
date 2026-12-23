/* Filamentár – ikony a jednoduché grafy (SVG); cievky a kresby tlačiarní sú v machines.js */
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
    screw: ic('<path d="M7 4h10l-2 4H9z"/><path d="M10 8v12h4V8"/><path d="M10 12h4M10 16h4"/>'),
    ring: ic('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/>'),
    chip: ic('<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 11.5h4"/><path d="M9.5 7V4M14.5 7V4M9.5 20v-3M14.5 20v-3M7 9.5H4M7 14.5H4M20 9.5h-3M20 14.5h-3"/>'),
    gear: ic('<circle cx="12" cy="12" r="5.8"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3.2M12 17.8V21M3 12h3.2M17.8 12H21M5.6 5.6l2.3 2.3M16.1 16.1l2.3 2.3M18.4 5.6l-2.3 2.3M7.9 16.1l-2.3 2.3"/>'),
    battery: ic('<rect x="2.8" y="7.5" width="16" height="9" rx="2"/><path d="M21.2 10.5v3"/><path d="M11.4 9.7l-2.2 2.6h3l-2.2 2.4"/>'),
    motor: ic('<rect x="3.5" y="6.5" width="11.5" height="11" rx="2.5"/><path d="M15 9.7h2.2v4.6H15"/><path d="M17.2 12H21"/><path d="M7 6.5v11"/>'),
    spring: ic('<path d="M6 3.5h12L6 7.8h12L6 12.1h12L6 16.4h12L6 20.5h12"/>'),
    nut: ic('<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><circle cx="12" cy="12" r="3.6"/>'),
    wrench: ic('<path d="M20.3 7.2a4.8 4.8 0 0 1-6.3 5.6l-6.6 6.7a2 2 0 0 1-2.9-2.9l6.7-6.6A4.8 4.8 0 0 1 16.8 3.7L14 6.5l.6 2.9 2.9.6z"/>'),
    ruler: ic('<path d="M3 15.8L15.8 3 21 8.2 8.2 21z"/><path d="M6.6 12.2l2 2M9.6 9.2l2.8 2.8M12.6 6.2l2 2"/>'),
    drop: ic('<path d="M12 3.2s6.3 6.6 6.3 11.2a6.3 6.3 0 0 1-12.6 0C5.7 9.8 12 3.2 12 3.2z"/><path d="M9 14.8a3 3 0 0 0 2.6 2.8"/>'),
    brush: ic('<path d="M20.5 3.5l-9 9"/><path d="M10 10.8a3.8 3.8 0 0 1 3.2 3.2c0 3.400-3.6 6-9.7 5.5 2.2-1.2 1.900-2.7 2.2-4.7a4 4 0 0 1 4.3-4z"/>'),
    cable: ic('<path d="M5 20.5v-13A3.5 3.5 0 0 1 12 7.5v9a3.5 3.5 0 0 0 7 0V12"/><rect x="16.5" y="7" width="5" height="5" rx="1"/><path d="M17.7 7V4.5M20.3 7V4.5"/>'),
    tape: ic('<circle cx="10.5" cy="11" r="7.5"/><circle cx="10.5" cy="11" r="2.8"/><path d="M10.5 18.5H21v-3"/>'),
    key: ic('<circle cx="8" cy="8" r="4.5"/><path d="M11.3 11.3l9 9"/><path d="M16 16l2.6-2.6M18.8 18.8l2-2"/>'),
    bag: ic('<path d="M5 8h14l-1 12.5H6z"/><path d="M8.8 11V7a3.2 3.2 0 0 1 6.400 0v4"/>'),
    star: ic('<path d="M12 3.3l2.7 5.5 6 .9-4.400 4.2 1.100 6-5.400-2.900-5.400 2.900 1.100-6L3.3 9.7l6-.9z"/>'),
    external: ic('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
    plug: ic('<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>'),
    wifi: ic('<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M6 12.5a9 9 0 0 1 12 0"/><path d="M9.5 16a4 4 0 0 1 5 0"/><path d="M12 19.5h.01"/>'),
    folder: ic('<path d="M3 6a1 1 0 0 1 1-1h5l2 2.5h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
    print: ic('<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>'),
    moon: ic('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'),
    sun: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>')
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

  /** Jednoduché stĺpce s hodnotou nad stĺpcom; posledný (aktuálny) je zvýraznený. */
  FM.charts.columns = (data, opts) => {
    opts = opts || {};
    const max = Math.max(1e-9, ...data.map(d => Number(d.value) || 0));
    return `<div class="colchart" role="img" aria-label="${U.esc((opts.label || 'Graf') + ': ' + data.map(d => `${d.title || d.label} ${(opts.full || opts.fmt || String)(d.value)}`).join(', '))}">${data.map((d, i) => `<div class="cc${i === data.length - 1 ? ' now' : ''}" title="${U.esc(`${d.title || d.label}: ${(opts.full || opts.fmt || String)(d.value)}${d.extra ? ', ' + d.extra : ''}`)}"><b>${U.esc(opts.fmt ? opts.fmt(d.value) : d.value)}</b><i style="height:${d.value > 0 ? Math.max(1.5, d.value / max * 100).toFixed(1) : 0}%"></i><span>${U.esc(d.label)}</span></div>`).join('')}</div>`;
  };

  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  /** Vodorovné pruhy s priamymi popismi. wide = dlhé názvy celé nad pruhom. */
  FM.charts.hbars = (data, opts) => {
    opts = opts || {};
    const max = Math.max(1e-9, ...data.map(d => d.value));
    return `<div class="hbars${opts.wide ? ' wide' : ''}">${data.map(d => `<div class="hbar"><span class="row lb" style="gap:6px">${d.color ? `<span class="dot" style="background:${d.color}"></span>` : ''}<span>${U.esc(d.label)}</span></span><div class="track"><div class="fill" style="width:${(d.value / max * 100).toFixed(1)}%"></div></div><span class="v">${U.esc(opts.fmt ? opts.fmt(d.value) : d.value)}</span></div>`).join('')}</div>`;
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
