/*
 * Filamentár – kresby tlačiarní podľa modelu a cievky zboku.
 * Rozmery sú v milimetroch skutočnej tlačiarne (1 jednotka SVG = 1 mm), takže vedľa seba sedia pomery.
 * Farby závislé od svetlého a tmavého režimu sú v app.css (triedy pm-*), ostatné sú priamo v kresbe.
 */
(function () {
  const FM = window.FM;
  const U = FM.util;
  let seq = 0;
  const uid = p => p + (++seq).toString(36);
  const r1 = v => Math.round(v * 10) / 10;
  const esc = U.esc;

  // ---------- Cievky zboku ----------
  const FLANGE = 'var(--flange)', CARDBOARD = '#9C7A50';
  /** Farba čiel cievky podľa typu (kartónová / plastová). */
  FM.flangeOf = s => (s && s.tareType === 'cardboard' ? CARDBOARD : FLANGE);
  /** Výplň návinu: jedna farba alebo prechod pri viacfarebnom filamente. */
  const woundFill = (hex, colors) => {
    if (!Array.isArray(colors) || colors.length < 2) return { defs: '', fill: hex || '#999999' };
    const id = uid('mc');
    return { defs: `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${colors.map((c, i) => `<stop offset="${(i / (colors.length - 1)).toFixed(3)}" stop-color="${esc(c)}"/>`).join('')}</linearGradient>`, fill: `url(#${id})` };
  };
  /** Cievka zboku ako na regáli: výška návinu medzi čelami = zostatok. */
  FM.spoolEdge = (hex, fraction, o) => {
    o = o || {};
    const w = o.w || 58, h = o.h || 142, fl = o.flange || FLANGE;
    const fr = Math.max(0, Math.min(1, Number(fraction) || 0));
    const f = 8 * w / 74, hub = h * 0.30, H = fr > 0 ? hub + (h * 0.93 - hub) * fr : hub, y = (h - H) / 2;
    const id = uid('se'), id2 = uid('sf');
    const wf = woundFill(hex, o.colors);
    let lines = '';
    for (let i = 0; i < Math.floor((w - 2 * f) / 4); i++) lines += `M${r1(f + 4 * i + 2)} ${r1(y)}v${r1(H)}`;
    const pale = fr > 0 && !wf.defs && U.luma(wf.fill) > 0.85;
    return `<svg class="spool-edge" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><defs>${wf.defs}
      <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".22" stop-color="#000" stop-opacity=".06"/><stop offset=".42" stop-color="#fff" stop-opacity=".30"/><stop offset=".62" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".46"/></linearGradient>
      <linearGradient id="${id2}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient></defs>
      ${fr > 0 ? `<rect x="${r1(f)}" y="${r1(y)}" width="${r1(w - 2 * f)}" height="${r1(H)}" fill="${esc(wf.fill)}"/><path d="${lines}" stroke="#000" stroke-opacity="${pale ? 0.09 : 0.13}"/><rect x="${r1(f)}" y="${r1(y)}" width="${r1(w - 2 * f)}" height="${r1(H)}" fill="url(#${id})"/>`
        : `<rect x="${r1(f)}" y="${r1(y)}" width="${r1(w - 2 * f)}" height="${r1(H)}" class="pm-hub"/>`}
      ${[0, w - f].map(x => `<rect x="${r1(x)}" y="0" width="${r1(f)}" height="${h}" rx="${r1(f * 0.4)}" fill="${fl}"/><rect x="${r1(x)}" y="0" width="${r1(f)}" height="${h}" rx="${r1(f * 0.4)}" fill="url(#${id2})"/>`).join('')}
      ${o.unknown ? `<text x="${w / 2}" y="${h / 2 + 7}" text-anchor="middle" class="pm-q" font-size="20">?</text>` : ''}</svg>`;
  };

  // ---------- Stavebné prvky ----------
  /** Cievka zboku v tlačiarni alebo v AMS. t = slot ({ color, remain, empty, unknown }). */
  function coil(x, y, w, h, t, active, dim) {
    if (!t || t.empty) return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" class="pm-empty"/>`;
    const f = w * 0.10;
    const fr = t.unknown ? 0 : t.remain >= 0 ? Math.min(1, t.remain / 100) : 0.75;
    const H = h * (0.34 + 0.60 * fr), yy = y + (h - H) / 2;
    const id = uid('co');
    const wf = woundFill(t.color || '#aaaaaa', t.colors);
    const ring = active ? `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="8" class="pm-act"/>` : '';
    return `<g${dim ? ` opacity="${dim}"` : ''}><defs>${wf.defs}<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".45"/><stop offset=".35" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient></defs>
      <rect x="${r1(x + f)}" y="${r1(yy)}" width="${r1(w - 2 * f)}" height="${r1(H)}" fill="${t.unknown ? '#5B667E' : esc(wf.fill)}"/><rect x="${r1(x + f)}" y="${r1(yy)}" width="${r1(w - 2 * f)}" height="${r1(H)}" fill="url(#${id})"/>
      <rect x="${x}" y="${y}" width="${r1(f)}" height="${h}" rx="3" fill="#8D97AB"/><rect x="${r1(x + w - f)}" y="${y}" width="${r1(f)}" height="${h}" rx="3" fill="#8D97AB"/>
      ${t.unknown ? `<text x="${x + w / 2}" y="${y + h / 2 + 14}" text-anchor="middle" fill="#fff" font-size="40" font-weight="700">?</text>` : ''}${ring}</g>`;
  }
  const SKIN = {
    grey: ['#6A7386', '#576074', '#4A5265', '#363D4D'],
    alu: ['#9AA4B6', '#7C879C', '#6B768B', '#4E586C'],
    deep: ['#59627A', '#474F64', '#3B4356', '#2B3140']
  };
  function body(x, y, w, h, skin) {
    const id = uid('bd'), c = SKIN[skin] || SKIN.grey;
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c[0]}"/><stop offset=".06" stop-color="${c[1]}"/><stop offset=".94" stop-color="${c[2]}"/><stop offset="1" stop-color="${c[3]}"/></linearGradient></defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="url(#${id})" stroke="#7F8AA0" stroke-opacity=".7" stroke-width="2"/><path d="M${x + 16} ${y + h}h46v6h-46zM${x + w - 62} ${y + h}h46v6h-46z" fill="#2A3040"/>`;
  }
  const screen = (x, y, w, h, lit) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#0A0E18" stroke="#7F8AA0" stroke-width="2.4"/><circle cx="${r1(x + h * 0.52)}" cy="${r1(y + h / 2)}" r="${r1(h * 0.27)}" fill="none" stroke="${lit ? '#FFC27A' : '#4A5877'}" stroke-width="5"/><path d="M${r1(x + h * 1.05)} ${r1(y + h * 0.34)}h${r1(w - h * 1.35)}M${r1(x + h * 1.05)} ${r1(y + h * 0.62)}h${r1((w - h * 1.35) * 0.6)}" stroke="#8FA6DC" stroke-opacity="${lit ? 0.9 : 0.4}" stroke-width="5" stroke-linecap="round"/></g>`;
  function light(x, y, w, h, cx, cy, r, on, cls) {
    if (!on) return '';
    const id = uid('li');
    return `<g${cls ? ` class="${cls}"` : ''}><defs><radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFE2B4" stop-opacity=".72"/><stop offset=".5" stop-color="#FFC27A" stop-opacity=".24"/><stop offset="1" stop-color="#FFC27A" stop-opacity="0"/></radialGradient></defs><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="url(#${id})"/></g>`;
  }
  const led = s => (s.failed ? '#FF6B6B' : s.busy ? '#7CF0A8' : '#5D6880');
  /** Hlava uzavretej tlačiarne; ny = výška trysky. col = farba nástroja (P3C, H3C). */
  function boxhead(cx, ny, s, col, dual) {
    const w = dual ? 92 : 66, noz = x => `<path d="M${x - 9} ${ny - 16}h18l-5 13h-8z" fill="${s.hot ? '#FF8A3D' : '#7D889F'}"/>`;
    return `<g class="toolhead">${s.hot ? `<ellipse class="glow" cx="${cx}" cy="${ny + 2}" rx="26" ry="9" fill="#FF8A3D"/>` : ''}${dual ? noz(cx) + `<path d="M${cx + 25} ${ny - 22}h18l-5 13h-8z" fill="#7D889F"/>` : noz(cx)}<rect x="${cx - 33}" y="${ny - 84}" width="${w}" height="68" rx="10" fill="#3A4256" stroke="#8D99B2" stroke-width="2.4"/><circle cx="${cx}" cy="${ny - 52}" r="17" fill="#1C2233" stroke="#8D99B2" stroke-width="2"/><circle cx="${cx - 33 + w - 11}" cy="${ny - 73}" r="4" fill="${led(s)}"/>${col ? `<rect x="${cx - 22}" y="${ny - 30}" width="44" height="9" rx="4" fill="${esc(col)}"/>` : ''}</g>`;
  }
  const arch = (x1, y1, x2, y2, up) => `<path d="M${x1} ${y1}C${x1} ${y1 - up} ${x2} ${y2 - up} ${x2} ${y2}" class="pm-tube"/>`;
  const metal = () => { const id = uid('gr'); return [`url(#${id})`, `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6EAF1"/><stop offset="1" stop-color="#A3ADBE"/></linearGradient></defs>`]; };
  /** Rameno X s hlavou tlačiarní s posuvnou podložkou; y = 0 je tryska. */
  function armhead(cx, L, R, slider, arcx, arcy, s) {
    return `${arch(cx + 14, -110, arcx, arcy, 150)}<rect x="${L}" y="-66" width="${R - L}" height="26" rx="5" fill="#D3DAE5" stroke="#7D889F" stroke-width="2"/><path d="M${L + 30} -53h${R - L - 60}" stroke="#8792A8" stroke-width="3" stroke-dasharray="3 26" stroke-linecap="round"/><path d="M${L - 4} -72h26v34l-8 26h-10l6 -26h-14z" fill="#8792A8"/><rect x="${L - 14}" y="-14" width="44" height="11" rx="4" fill="#5B667E"/><rect x="${slider[0]}" y="-84" width="${slider[1]}" height="62" rx="7" fill="#BAC3D2" stroke="#7D889F" stroke-width="2"/>
      <g class="toolhead">${s.hot ? `<ellipse class="glow" cx="${cx}" cy="2" rx="27" ry="9" fill="#FF8A3D"/>` : ''}<path d="M${cx - 9} -14h18l-5 12h-8z" fill="${s.hot ? '#FF8A3D' : '#7D889F'}"/><path d="M${cx - 38} -22h76l-10 11h-56z" fill="#4A5470"/><rect x="${cx - 33}" y="-112" width="66" height="92" rx="9" fill="#EEF1F6" stroke="#7D889F" stroke-width="2.4"/><rect x="${cx - 14}" y="-134" width="12" height="24" rx="3" fill="#AEB8C9"/><circle cx="${cx}" cy="-64" r="15" fill="#39425A"/><circle cx="${cx}" cy="-64" r="7" fill="${s.failed ? '#FF6B6B' : s.hot ? '#FFC27A' : '#7D889F'}"/></g>`;
  }
  /** Skrinka AMS so 4 cievkami (na tlačiarni alebo vedľa nej); y = horný okraj, výška 230. */
  function amsBox(x, y, w, trays, act) {
    const n = Math.max(1, trays.length), gap = 9, cw = Math.min(110, (w - 2 * 22 - gap * (n - 1)) / n), x0 = x + (w - n * cw - (n - 1) * gap) / 2;
    const slots = trays.map((t, i) => ({ x: r1(x0 + i * (cw + gap)), t }));
    return {
      svg: `<rect x="${x}" y="${y + 118}" width="${w}" height="112" rx="16" fill="#2B3142" stroke="#7F8AA0" stroke-opacity=".7" stroke-width="2"/>
      ${slots.map((s, i) => coil(s.x, y + 34, r1(cw), 134, s.t, act === s.t.global)).join('')}
      <rect x="${x}" y="${y + 146}" width="${w}" height="84" rx="16" fill="#353C4E" stroke="#7F8AA0" stroke-opacity=".7" stroke-width="2"/>${slots.map(s => `<circle cx="${r1(s.x + cw / 2)}" cy="${y + 188}" r="6" fill="${act === s.t.global ? '#FFC27A' : s.t.empty ? '#4A5470' : '#9FB0D4'}"/>`).join('')}
      <path d="M${x + 8} ${y + 132}V${y + 58}Q${x + 8} ${y + 14} ${x + 56} ${y + 14}H${x + w - 56}Q${x + w - 8} ${y + 14} ${x + w - 8} ${y + 58}V${y + 132}" class="pm-lid"/>`,
      slots: slots.map(s => ({ g: s.t.global, x: r1(s.x + cw), y: y + 62 }))
    };
  }
  /** Stojan AMS lite: 2 × 2 cievky; ty = posun tak, aby stál na stole. */
  function amsLite(tx, ty, trays, act) {
    const [m, defs] = metal();
    const pos = [[42, 194], [162, 194], [42, 346], [162, 346]];
    return {
      svg: `<g transform="translate(${tx} ${ty})">${defs}<path d="M128 250h28v252h-28z" fill="#A3ADBE"/><rect x="62" y="500" width="160" height="34" rx="10" fill="${m}" stroke="#7D889F" stroke-width="2"/><rect x="100" y="300" width="84" height="84" rx="16" fill="#D3DAE5" stroke="#7D889F" stroke-width="2"/><path d="M46 262H238M46 414H238" stroke="#8792A8" stroke-width="12" stroke-linecap="round"/>${pos.map((p, i) => coil(p[0], p[1], 80, 138, trays[i], !!trays[i] && act === trays[i].global)).join('')}</g>`,
      slots: pos.map((p, i) => ({ g: trays[i] && trays[i].global, x: tx + p[0] + 84, y: ty + p[1] + 68 }))
    };
  }
  /** Externá cievka zboku na držiaku vpravo. */
  const holder = (x, y, t, act) => ({ svg: `<path d="M${x} ${y}h100" stroke="#8792A8" stroke-width="12" stroke-linecap="round"/>${coil(x + 24, y - 68, 72, 136, t, act)}`, slots: [{ g: '254', x: x + 100, y }] });

  // ---------- Výtlačok ----------
  const VASE = (x, y, w, h) => { const X = v => r1(x + v / 90 * w), Y = v => r1(y + v / 150 * h); return `M${X(1)} ${Y(149)}L${X(4)} ${Y(122)}C${X(20)} ${Y(82)} ${X(20)} ${Y(57)} ${X(10)} ${Y(1)}H${X(80)}C${X(70)} ${Y(57)} ${X(70)} ${Y(82)} ${X(86)} ${Y(122)}L${X(89)} ${Y(149)}Z`; };
  /** Výtlačok na podložke: obrázok zo slicera vyfarbený zdola podľa priebehu, inak jednoduchý tvar vo farbe filamentu. */
  function printed(cx, base, maxW, maxH, s) {
    if (!s.show) return { svg: '', h: 0, full: 0 };
    let w, h;
    if (s.img) { const k = Math.min(maxW / s.img.w, maxH / s.img.h); w = s.img.w * k; h = s.img.h * k; } else { h = Math.min(150, maxH); w = h * 0.6; }
    const x = r1(cx - w / 2), top = base - h, cut = r1(top + h * (1 - s.p));
    const clip = uid('cl');
    const rect = (y0, y1) => `<rect x="${r1(x - 4)}" y="${r1(y0)}" width="${r1(w + 8)}" height="${r1(Math.max(0, y1 - y0))}"/>`;
    let out = `<defs><clipPath id="${clip}">${rect(cut, base + 1)}</clipPath></defs>`;
    if (s.img) {
      const im = extra => `<image href="${esc(s.img.src)}" x="${x}" y="${r1(top)}" width="${r1(w)}" height="${r1(h)}" ${extra}/>`;
      if (s.p < 1) out += im('class="pm-ghost"');
      if (s.p > 0) out += `<g clip-path="url(#${clip})">${im('')}</g>`;
    } else {
      const d = VASE(x, top, w, h);
      if (s.p < 1 && !s.failed) out += `<path d="${d}" class="pm-plan"/>`;
      const bands = s.bands && s.bands.length > 1 ? s.bands : null;
      if (bands) {
        bands.forEach((b, i) => {
          const from = i === 0 ? 0 : Math.max(0, Math.min(1, Number(b.from) || 0));
          const to = i + 1 < bands.length ? Math.max(from, Math.min(1, Number(bands[i + 1].from) || 0)) : 1;
          const y0 = Math.max(base - h * to, cut), y1 = base - h * from + (i === 0 ? 1 : 0.6);
          if (y1 - y0 <= 0.1) return;
          const id = uid('bn');
          out += `<defs><clipPath id="${id}">${rect(y0, y1)}</clipPath></defs><path d="${d}" fill="${esc(b.color || s.color)}" clip-path="url(#${id})"/>`;
        });
      } else if (s.p > 0) out += `<path d="${d}" fill="${esc(s.color)}" clip-path="url(#${clip})"/>`;
      if (s.p > 0) out += `<path d="${d}" class="pm-edge${s.failed ? ' bad' : U.luma(s.color) < 0.2 ? ' light' : ''}" clip-path="url(#${clip})"/>`;
    }
    return { svg: out, h: h * s.p, full: h };
  }

  // ---------- Modely ----------
  const SHAPE = {
    'P1P': { w: 389, h: 458, skin: 'grey', bare: true, scr: [96, 46] }, 'P1S': { w: 389, h: 458, skin: 'deep', scr: [96, 46] }, 'P2S': { w: 392, h: 472, skin: 'grey', scr: [120, 66] },
    'X1': { w: 389, h: 457, skin: 'alu', scr: [124, 70] }, 'X1C': { w: 389, h: 457, skin: 'alu', scr: [124, 70] }, 'X1E': { w: 389, h: 457, skin: 'alu', scr: [124, 70] },
    'X2D': { w: 392, h: 478, skin: 'alu', scr: [124, 70] },
    'H2S': { w: 492, h: 626, skin: 'alu', scr: [140, 80] }, 'H2D': { w: 492, h: 626, skin: 'alu', scr: [140, 80] }, 'H2D Pro': { w: 492, h: 626, skin: 'deep', scr: [140, 80] }, 'H2C': { w: 492, h: 626, skin: 'alu', scr: [140, 80] },
    'P3C': { w: 414, h: 540, skin: 'grey', scr: [118, 62], rack: [4, 3] }, 'H3C': { w: 492, h: 626, skin: 'alu', scr: [130, 70], rack: [5, 4] }
  };

  /** Uzavretá tlačiareň (P, X, H): podložka klesá, hlava ostáva hore. */
  function boxMachine(model, prof, s, units, ext) {
    const M = SHAPE[model] || SHAPE.P2S, W = M.w;
    const slots = [];
    let back = '', y0 = 24, tr = [];
    let side = units.slice();
    if (M.rack) {
      // AMS v tlačiarni (P3C, H3C): cievky na streche v dvoch radoch, pod nimi okienko s hadičkami
      const RA = FM.models.RACK_AMS, ui = side.findIndex(u => RA[Number(u.id)]);
      const n = M.rack[0] + M.rack[1];
      const unit = ui >= 0 ? side.splice(ui, 1)[0] : null;
      tr = Array.from({ length: n }, (_, i) => (unit && unit.trays.find(t => Number(t.id) === i)) || { empty: true });
      const step = (W - 48) / M.rack[0], cw = r1(step - 7.5);
      const fx = i => r1(38 + i * step), rx = i => r1(38 + step * 0.55 + i * step);
      const isA = t => !t.empty && t.global === s.now;
      const R = 14 + W;
      back += `<path d="M14 214V86Q14 14 92 14H${R - 78}Q${R} 14 ${R} 86V214L${R - 8} 404H22z" fill="#2B3142" stroke="#7F8AA0" stroke-opacity=".7" stroke-width="2"/><g class="pm-inrack">`;
      // sloty sa striedajú ako na tlačiarni: vpredu 1, 3, 5, 7, vzadu 2, 4, 6
      for (let i = 0; i < M.rack[1]; i++) { const t = tr[2 * i + 1]; back += coil(rx(i), 26, r1(cw - 4), 108, t, isA(t), 0.92); slots.push({ g: t.global, x: r1(rx(i) + cw), y: 80 }); }
      for (let i = 0; i < M.rack[0]; i++) { const t = tr[2 * i]; back += coil(fx(i), 86, cw, 126, t, isA(t)); slots.push({ g: t.global, x: r1(fx(i) + cw + 4), y: 120 }); }
      back += `</g><path d="M22 212V88Q22 22 94 22H${R - 80}Q${R - 8} 22 ${R - 8} 88V212" class="pm-lid"/><rect x="14" y="206" width="${W}" height="26" rx="8" fill="#3D4558" stroke="#7F8AA0" stroke-opacity=".7" stroke-width="2"/><path d="M44 252H${W - 16}L${W - 22} 386H50z" fill="#0B1122" stroke="#5E6980" stroke-width="2.4"/>`;
      tr.forEach((t, i) => {
        const x1 = r1(70 + i * (W - 112) / (n - 1)), x2 = r1(110 + i * (W - 192) / (n - 1));
        back += `<path d="M${x1} 254C${x1} 320 ${x2} 320 ${x2} 386" fill="none" stroke="#DCE5F7" stroke-opacity=".28" stroke-width="9"/>${t.empty ? '' : `<path d="M${x1} 254C${x1} 320 ${x2} 320 ${x2} 386" fill="none" stroke="${esc(t.color || '#8D97AB')}" stroke-width="${isA(t) ? 6 : 5}"/>`}`;
      });
      y0 = 404;
    } else {
      const i = side.findIndex(u => u.trays.length > 1);
      if (i >= 0) { const b = amsBox(22, 0, W - 16, side.splice(i, 1)[0].trays, s.now); back += b.svg; slots.push(...b.slots); y0 = 234; }
    }
    const top = y0 + (M.rack ? 70 : 62), cx = 14 + W / 2;
    const railY = y0 + (M.rack ? 196 : 122), noz = railY + (M.rack ? 56 : 60), bottom = y0 + M.h - (M.rack ? 28 : 34);
    const inX = M.rack ? 36 : 34, inW = W - 40 - (M.rack ? 4 : 0);
    back += body(14, y0, W, M.h, M.skin) + `<rect x="${inX}" y="${top}" width="${inW}" height="${M.h - (top - y0) - 24}" rx="6" fill="#0B1122" ${M.bare ? 'fill-opacity=".55" ' : ''}stroke="#232A3A" stroke-width="5"/>` + light(inX + 4, top + 4, inW - 8, M.h - (top - y0) - 32, cx, noz - 96, 320, s.lit);
    if (M.rack) {
      // stojan s nástrojmi: nástroj, ktorým sa práve tlačí, je na hlave a v stojane chýba
      const n = M.rack[0] + M.rack[1], st = (W - 64) / n;
      back += `<rect x="44" y="${top + 8}" width="${W - 60}" height="16" rx="5" fill="#5B667E"/>`;
      tr.forEach((t, i) => {
        const x = r1(49 + i * st), w = r1(st - 6);
        back += s.busy && !t.empty && t.global === s.now
          ? `<rect x="${x}" y="${top + 26}" width="${w}" height="50" rx="7" fill="none" stroke="#9FB0D4" stroke-opacity=".7" stroke-width="2.4" stroke-dasharray="6 5"/>`
          : `<rect x="${x}" y="${top + 26}" width="${w}" height="46" rx="7" fill="#3A4256" stroke="#8D99B2" stroke-width="2"/><rect x="${x + 7}" y="${top + 34}" width="${r1(w - 14)}" height="20" rx="5" fill="${t.empty ? '#5B667E' : esc(t.color || '#8D97AB')}"/><path d="M${r1(x + w / 2 - 7)} ${top + 72}h14l-4 11h-6z" fill="#8D99B2"/>`;
      });
    }
    back += `<path d="M${inX + 28} ${railY - 52}V${bottom + 4}M${inX + inW - 28} ${railY - 52}V${bottom + 4}" stroke="#8D99B2" stroke-opacity=".5" stroke-width="5"/><path d="M${inX + 8} ${railY}H${inX + inW - 8}" stroke="#A7B2C9" stroke-width="10"/>`;
    // výtlačok a podložka: orezané vnútrom komory
    const win = uid('wn'), bw = W * 0.74;
    const maxH = Math.min(190, bottom - noz - 14);
    const probe = printed(cx, 0, bw * 0.74, maxH, s);
    const bed = s.show ? Math.min(noz + 3 + probe.h + (s.done ? 24 : 0), bottom) : noz + (bottom - noz) * 0.5;
    const obj = printed(cx, bed + 3, bw * 0.74, maxH, s);
    const clipTop = M.rack ? top + 86 : top + 4;
    const mid = `<defs><clipPath id="${win}"><rect x="${inX + 4}" y="${clipTop}" width="${inW - 8}" height="${y0 + M.h - 28 - clipTop}"/></clipPath></defs><g clip-path="url(#${win})"><rect x="${r1(cx - bw / 2)}" y="${r1(bed)}" width="${r1(bw)}" height="7" rx="3" fill="#C8A95F"/><rect x="${r1(cx - bw / 2)}" y="${r1(bed + 6)}" width="${r1(bw)}" height="9" rx="3" fill="#39425A"/>${obj.svg}</g>`;
    const actTray = M.rack && s.busy ? tr.find(t => !t.empty && t.global === s.now) : null;
    let front = boxhead(cx, noz, s, actTray && actTray.color, prof.kind === 'dual');
    if (!M.bare) front += `<path d="M${inX + 10} ${top + 6}h106L${inX + 10} ${top + 176}z" fill="#fff" fill-opacity=".05"/><rect x="${W - 30}" y="${noz + 60}" width="34" height="13" rx="6" fill="#D5DBE6"/>`;
    front += screen(30, y0 - (M.rack ? 4 : 20), M.scr[0], M.scr[1], s.busy);
    let width = W + 28;
    const H = y0 + M.h + 10;
    let extra = '';
    // ďalšie jednotky AMS stoja vedľa tlačiarne, najviac dve na sebe
    side.forEach((u, i) => {
      const col = Math.floor(i / 2), w = u.trays.length > 1 ? 376 : 150, k = 0.62;
      const x = W + 44 + col * 250, y = H - 6 - 230 * k * (i % 2 + 1);
      const b = amsBox(0, 0, w, u.trays, s.now);
      extra += `<g transform="translate(${x} ${r1(y)}) scale(${k})">${b.svg}</g>`;
      b.slots.forEach(q => slots.push({ g: q.g, x: r1(x + q.x * k), y: r1(y + q.y * k) }));
      width = Math.max(width, x + w * k + 8);
    });
    if (ext) { const h = holder(W + 14, y0 + 118, ext, s.now === '254' || s.busy); extra = h.svg + extra; slots.push(...h.slots); width = Math.max(width, W + 124); }
    return { w: r1(width), h: H, svg: back + mid + front + extra, slots, noz: [r1(cx + 30), r1(noz - 56)], layer: [r1(cx + bw * 0.36), r1(bed + 4)] };
  }

  /** Tlačiareň s posuvnou podložkou (A1, A1 mini, A2L): rameno s hlavou stúpa s výtlačkom. */
  function openMachine(model, prof, s, units, ext) {
    const mini = prof.size === 'mini', [m, defs] = metal();
    const cx = mini ? 146 : 184, bed = mini ? 428 : 456, H = mini ? 530 : 546;
    let back = defs, front, extra, width, ax;
    if (mini) {
      ax = 372;
      back += light(0, 40, 360, 420, 148, 300, 146, s.lit, 'pm-warm');
      extra = screen(150, 462, 104, 46, s.busy);
      width = 396;
    } else {
      ax = 418;
      back += light(0, 60, 440, 430, 184, 330, 176, s.lit, 'pm-warm');
      extra = screen(330, 476, 92, 48, s.busy);
      width = 438;
    }
    const slots = [];
    units.forEach(u => {
      if (u.trays.length > 1) { const l = amsLite(width + (mini ? 0 : 32), H - 546 + 1, u.trays, s.now); back += l.svg; slots.push(...l.slots); width += mini ? 254 : 286; }
      else { const b = amsBox(0, 0, 150, u.trays, s.now), k = 0.62, y = H - 6 - 230 * k; back += `<g transform="translate(${width + 14} ${r1(y)}) scale(${k})">${b.svg}</g>`; b.slots.forEach(q => slots.push({ g: q.g, x: r1(width + 14 + q.x * k), y: r1(y + q.y * k) })); width += 116; }
    });
    if (ext) { const h = holder(mini ? 330 : 360, mini ? 150 : 190, ext, s.now === '254' || s.busy); back += h.svg; slots.push(...h.slots); width = Math.max(width, mini ? 456 : 484); }
    if (mini) back += `<rect x="298" y="120" width="48" height="346" rx="5" fill="${m}" stroke="#7D889F" stroke-width="2"/><path d="M312 134v320" stroke="#6D788F" stroke-width="7"/><rect x="294" y="112" width="56" height="28" rx="7" fill="#A3ADBE"/><path d="M30 462h60v-14h180v14h96q12 0 12 12v34q0 12 -12 12H30q-12 0 -12 -12v-34q0 -12 12 -12z" fill="${m}" stroke="#7D889F" stroke-width="2"/><rect x="36" y="518" width="50" height="9" rx="4" fill="#4A5470"/><rect x="310" y="518" width="50" height="9" rx="4" fill="#4A5470"/><rect x="110" y="440" width="70" height="12" fill="#5B667E"/><rect x="14" y="428" width="262" height="11" rx="4" fill="#C8A95F"/><rect x="14" y="437" width="262" height="6" rx="3" fill="#39425A"/>`;
    else back += `<rect x="56" y="118" width="324" height="30" rx="7" fill="#D3DAE5" stroke="#7D889F" stroke-width="2"/><rect x="54" y="116" width="54" height="38" rx="7" fill="#A3ADBE"/><rect x="328" y="116" width="54" height="38" rx="7" fill="#A3ADBE"/>${[62, 336].map(x => `<rect x="${x}" y="128" width="38" height="358" rx="4" fill="${m}" stroke="#7D889F" stroke-width="2"/><path d="M${x + 27} 140v334" stroke="#6D788F" stroke-width="7"/>`).join('')}<rect x="8" y="484" width="420" height="50" rx="12" fill="${m}" stroke="#7D889F" stroke-width="2"/><rect x="24" y="532" width="60" height="10" rx="4" fill="#4A5470"/><rect x="352" y="532" width="60" height="10" rx="4" fill="#4A5470"/><rect x="150" y="470" width="136" height="16" fill="#5B667E"/><rect x="34" y="456" width="300" height="12" rx="4" fill="#C8A95F"/><rect x="34" y="466" width="300" height="7" rx="3" fill="#39425A"/>`;
    const obj = printed(cx, bed + 4, mini ? 200 : 220, 150, s);
    const tip = s.show ? (s.done ? bed - obj.full - 34 : bed + 2 - obj.h) : bed - 110;
    front = `<g transform="translate(0 ${r1(tip)})">${armhead(cx, mini ? 20 : 18, ax, mini ? [290, 92] : [336, 96], mini ? 344 : 408, -84, s)}</g>`;
    return { w: width, h: H, svg: back + obj.svg + front + extra, slots, noz: [cx, r1(tip - 136)], layer: null, open: true, top: mini ? 60 : 112 };
  }

  /**
   * Kresba tlačiarne.
   * @param model názov modelu (určuje tvar)
   * @param st    { gcodeState, percent, layer, totalLayers, nozzle, light, ams, vt, trayNow, color, bands }
   * @param opts  { ams: false – bez cievok, amsType – z úpravy tlačiarne, img – orezaný obrázok výtlačku }
   * @returns { svg, w, h, slot, noz, layer } – rozmery v mm a body, ku ktorým sa kreslia popisy
   */
  FM.machine = (model, st, opts) => {
    opts = opts || {}; st = st || {};
    const models = FM.models, prof = models.modelProfile(model);
    const state = st.gcodeState || 'IDLE';
    const running = state === 'RUNNING' || state === 'PREPARE', paused = state === 'PAUSE', failed = state === 'FAILED', done = state === 'FINISH';
    const show = running || paused || failed || done || !!opts.demoObject;
    const progress = st.totalLayers > 0 ? st.layer / st.totalLayers : U.n(st.percent) / 100;
    const s = {
      show, done, failed, busy: running || paused, lit: running || paused || st.light === 'on',
      hot: !!(st.nozzle && st.nozzle.cur > 60), p: show ? (done ? 1 : Math.max(0, Math.min(1, progress || 0))) : 0,
      now: running || paused ? String(st.trayNow) : null, color: st.color || '#2FA84F', bands: st.bands, img: opts.img || null
    };
    const units = opts.ams === false ? [] : (st.ams || []).map(u => ({ id: String(u.id), trays: (u.trays || []).map(t => Object.assign({ global: models.slotGlobal(u.id, t.id) }, t)) })).filter(u => u.trays.length);
    const vt = st.vt && !st.vt.empty ? st.vt : null;
    // tlačiareň, ktorá AMS nehlási, ale má ho nastavené: prázdna jednotka; s externou cievkou platí cievka
    if (!units.length && !vt && !prof.tools && opts.ams !== false && opts.amsType && opts.amsType !== 'none') units.push({ id: '0', trays: Array.from({ length: opts.amsType === 'AMS HT' ? 1 : 4 }, () => ({ empty: true })) });
    const ext = opts.ams === false ? null : !units.length || (s.now === '254' && vt) ? vt : null;
    const a = prof.kind === 'open' ? openMachine(model, prof, s, units, ext) : boxMachine(model, prof, s, units, ext);
    const k = prof.size === 'large' ? 1.16 : 1; // A2L je väčšia A1
    const cls = ['printer-svg', running ? 'running' : '', paused ? 'running paused' : '', failed ? 'failed' : ''].filter(Boolean).join(' ');
    const slot = s.now ? a.slots.find(x => x.g === s.now) : ext ? a.slots.find(x => x.g === '254') : null;
    const pt = q => (q ? [r1(q[0] * k), r1(q[1] * k)] : null);
    return {
      svg: `<svg class="${cls}" viewBox="0 0 ${a.w} ${a.h}" role="img" aria-label="Tlačiareň ${esc(model)}">${a.svg}</svg>`,
      w: r1(a.w * k), h: r1(a.h * k), open: !!a.open, top: r1((a.top || 0) * k), slot: slot ? pt([slot.x, slot.y]) : null, noz: pt(a.noz), layer: pt(a.layer)
    };
  };
  FM.printerSvg = (model, st, opts) => FM.machine(model, st, opts).svg;

  // ---------- Obrázok výtlačku zo slicera ----------
  const trimmed = new Map();
  /**
   * Obrázok zo slicera orezaný na samotný výtlačok (priehľadné alebo jednofarebné okolie preč).
   * Vráti { src, w, h }, null keď sa nedá použiť, undefined kým sa pripravuje (potom zavolá onReady).
   */
  FM.printImage = (url, onReady) => {
    if (!url) return null;
    if (trimmed.has(url)) { const v = trimmed.get(url); if (v === 'wait') return undefined; return v; }
    trimmed.set(url, 'wait');
    if (trimmed.size > 60) trimmed.delete(trimmed.keys().next().value);
    const im = new Image();
    const done = v => { trimmed.set(url, v); if (onReady) onReady(); };
    im.onerror = () => done(null);
    im.onload = () => { try { done(trimImage(im)); } catch (e) { done(null); } };
    im.src = url;
    return undefined;
  };
  function trimImage(im) {
    const W = im.naturalWidth, H = im.naturalHeight;
    if (!W || !H) return null;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const D = g.getImageData(0, 0, W, H), d = D.data;
    const edge = [];
    for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
    const clear = edge.filter(i => d[i * 4 + 3] < 20).length / edge.length;
    if (clear < 0.6) {
      // nepriehľadné pozadie: ak je okolo jednej farby, odstráni sa od okrajov dovnútra; inak je to fotka
      const c0 = [d[0], d[1], d[2]];
      const near = i => Math.abs(d[i * 4] - c0[0]) + Math.abs(d[i * 4 + 1] - c0[1]) + Math.abs(d[i * 4 + 2] - c0[2]) < 42;
      if (edge.filter(near).length / edge.length < 0.92) return null;
      const seen = new Uint8Array(W * H), stack = edge.filter(near);
      stack.forEach(i => { seen[i] = 1; });
      while (stack.length) {
        const i = stack.pop(); d[i * 4 + 3] = 0;
        const x = i % W, y = (i - x) / W;
        [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].forEach(([a, b]) => { if (a < 0 || b < 0 || a >= W || b >= H) return; const j = b * W + a; if (!seen[j] && near(j)) { seen[j] = 1; stack.push(j); } });
      }
      g.putImageData(D, 0, 0);
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 12 || h < 8) return null;
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    o.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, w, h);
    return { src: o.toDataURL('image/png'), w, h };
  }
})();
