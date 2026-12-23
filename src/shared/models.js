/*
 * Filamentár – zdieľané údaje: modely tlačiarní, materiály, predvolené nastavenia.
 * Funguje v hlavnom procese (require) aj v okne aplikácie (window.FM.models).
 *
 * Príkon pri tlači: Bambu Lab Wiki „Power consumption“ (priemer pri tlači pri 220 V).
 * Hodnoty označené estimated:true oficiálne nie sú zverejnené – sú to odhady
 * podľa podobných modelov a dajú sa prepísať v nastaveniach tlačiarne.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.FM = root.FM || {}; root.FM.models = mod; }
})(typeof self !== 'undefined' ? self : this, function () {
  // kind: open = posuvná podložka (A-séria), enclosed = uzavretá CoreXY, dual = uzavretá s dvomi tryskami
  // camera: jpeg6000 = vlastný JPEG stream na porte 6000, rtsps322 = RTSPS (potrebuje ffmpeg)
  const PRINTER_MODELS = {
    // A-séria – posuvná podložka
    'A1 mini': { kind: 'open', size: 'mini', camera: 'jpeg6000', idle: 7, power: { PLA: 80, PETG: 75 }, price: 249, lifetimeHours: 4000 },
    'A1':      { kind: 'open', size: 'std', camera: 'jpeg6000', idle: 5, power: { PLA: 95, ABS: 200, PC: 150 }, price: 399, lifetimeHours: 5000 },
    'A2L':     { kind: 'open', size: 'large', camera: 'jpeg6000', idle: 8, power: { PLA: 130, PETG: 130, ABS: 230 }, price: 469, lifetimeHours: 5000, estimated: true },
    // P-séria
    'P1P':     { kind: 'enclosed', open: true, camera: 'jpeg6000', idle: 5.5, power: { PLA: 110, ABS: 170, PC: 160 }, price: 499, lifetimeHours: 8000 },
    'P1S':     { kind: 'enclosed', camera: 'jpeg6000', idle: 6, power: { PLA: 105, ABS: 140, PC: 135 }, price: 649, lifetimeHours: 8000 },
    'P2S':     { kind: 'enclosed', camera: 'rtsps322', idle: 8, power: { PLA: 110, PETG: 110, ABS: 150, PC: 140 }, price: 599, lifetimeHours: 8000, estimated: true },
    'P3C':     { kind: 'enclosed', tools: 7, camera: 'rtsps322', idle: 12, power: { PLA: 150, PETG: 150, ABS: 210, PC: 230 }, price: 1149, lifetimeHours: 7000, estimated: true, ams: 'AMS 3P' },
    // X-séria
    'X1':      { kind: 'enclosed', camera: 'rtsps322', idle: 9.5, power: { PLA: 105, ABS: 150, PC: 135 }, price: 999, lifetimeHours: 8000 },
    'X1C':     { kind: 'enclosed', camera: 'rtsps322', idle: 9.5, power: { PLA: 105, ABS: 150, PC: 135 }, price: 1199, lifetimeHours: 8000 },
    'X1E':     { kind: 'enclosed', camera: 'rtsps322', idle: 16, power: { PLA: 185, ABS: 260, PC: 230 }, price: 2499, lifetimeHours: 8000 },
    'X2D':     { kind: 'dual', camera: 'rtsps322', idle: 15, power: { PLA: 140, PETG: 140, ABS: 220, PC: 240 }, price: 649, lifetimeHours: 7000, estimated: true },
    // H-séria
    'H2S':     { kind: 'enclosed', big: true, camera: 'rtsps322', idle: 22, power: { PLA: 175, PETG: 140, ABS: 280, PC: 360 }, price: 1299, lifetimeHours: 8000, estimated: true },
    'H2D':     { kind: 'dual', big: true, camera: 'rtsps322', idle: 26, power: { PLA: 197, PETG: 150, ABS: 300, PC: 395 }, price: 1899, lifetimeHours: 8000 },
    'H2D Pro': { kind: 'dual', big: true, camera: 'rtsps322', idle: 26, power: { PLA: 197, PETG: 150, ABS: 300, PC: 395 }, price: 2499, lifetimeHours: 8000 },
    'H2C':     { kind: 'dual', big: true, camera: 'rtsps322', idle: 26, power: { PLA: 200, PETG: 155, ABS: 300, PC: 395 }, price: 2199, lifetimeHours: 8000, estimated: true },
    'H3C':     { kind: 'enclosed', big: true, tools: 9, camera: 'rtsps322', idle: 28, power: { PLA: 220, PETG: 180, ABS: 330, PC: 420 }, price: 2499, lifetimeHours: 8000, estimated: true, ams: 'AMS 3H' },
    'Iný':     { kind: 'enclosed', camera: 'none', idle: 8, power: { PLA: 110, ABS: 170, PC: 160 }, price: 500, lifetimeHours: 5000, estimated: true }
  };

  // Bambu Lab Wiki: príkon AMS jednotiek počas tlače a pri sušení (W)
  const AMS_TYPES = {
    none:       { label: 'Bez AMS', working: 0, drying: 0 },
    'AMS lite': { label: 'AMS lite', working: 3.7, drying: 0 },
    AMS:        { label: 'AMS', working: 5.8, drying: 0 },
    'AMS 2 Pro':{ label: 'AMS 2 Pro', working: 12, drying: 80 },
    'AMS HT':   { label: 'AMS HT', working: 12, drying: 170 },
    'AMS 3P':   { label: 'AMS 3P (P3C)', working: 12, drying: 0, estimated: true },
    'AMS 3H':   { label: 'AMS 3H (H3C)', working: 12, drying: 170, estimated: true }
  };

  // powerClass: ku ktorému stĺpcu príkonu sa materiál priradí
  const MATERIALS = {
    'PLA':     { density: 1.24, price: 20, powerClass: 'PLA', nozzle: '190–230 °C', bed: '35–65 °C' },
    'PLA-CF':  { density: 1.22, price: 32, powerClass: 'PLA', nozzle: '210–240 °C', bed: '35–65 °C' },
    'PETG':    { density: 1.27, price: 20, powerClass: 'PETG', nozzle: '230–260 °C', bed: '65–80 °C' },
    'PETG-CF': { density: 1.25, price: 30, powerClass: 'PETG', nozzle: '240–270 °C', bed: '65–80 °C' },
    'ABS':     { density: 1.04, price: 22, powerClass: 'ABS', nozzle: '240–270 °C', bed: '90–100 °C' },
    'ASA':     { density: 1.07, price: 25, powerClass: 'ABS', nozzle: '240–270 °C', bed: '90–100 °C' },
    'TPU':     { density: 1.21, price: 32, powerClass: 'PLA', nozzle: '220–240 °C', bed: '30–35 °C' },
    'PC':      { density: 1.20, price: 35, powerClass: 'PC', nozzle: '260–280 °C', bed: '100–110 °C' },
    'PA':      { density: 1.14, price: 45, powerClass: 'PC', nozzle: '260–290 °C', bed: '80–100 °C' },
    'PA-CF':   { density: 1.20, price: 70, powerClass: 'PC', nozzle: '270–300 °C', bed: '80–100 °C' },
    'PET-CF':  { density: 1.30, price: 65, powerClass: 'PC', nozzle: '260–290 °C', bed: '80–100 °C' },
    'PVA':     { density: 1.23, price: 60, powerClass: 'PLA', nozzle: '220–250 °C', bed: '35–60 °C' },
    'Support': { density: 1.24, price: 45, powerClass: 'PLA', nozzle: '190–240 °C', bed: '35–65 °C' },
    'Iný':     { density: 1.24, price: 25, powerClass: 'PLA', nozzle: '', bed: '' }
  };

  // Ak tabuľka modelu nemá hodnotu pre triedu, prepočíta sa z PLA týmto koeficientom.
  const POWER_CLASS_FALLBACK = { PLA: 1, PETG: 1, ABS: 1.45, PC: 1.4 };

  // Hmotnosť prázdnej cievky (g) – orientačné hodnoty, dajú sa upraviť pri každej cievke.
  // Typ cievky = hmotnosť prázdnej cievky pri vážení. Refill Bambu Lab je prvý a pre nové cievky Bambu Lab predvolený.
  const SPOOL_TARES = [
    { key: 'bambu-refill', label: 'Bambu Lab – refill na opakovane použiteľnej cievke', grams: 250, bambu: true },
    { key: 'bambu-refill-loose', label: 'Bambu Lab – refill bez cievky (váži sa samotný)', grams: 0, bambu: true },
    { key: 'bambu-spool', label: 'Bambu Lab – filament s plastovou cievkou', grams: 250, bambu: true },
    { key: 'bambu-ht', label: 'Bambu Lab – vysokoteplotná cievka (sivá)', grams: 216, bambu: true },
    { key: 'cardboard', label: 'Kartónová cievka (1 kg)', grams: 140 },
    { key: 'other', label: 'Plastová cievka iného výrobcu', grams: 230 }
  ];
  /** Čo slot AMS hlási (materiál, rad, farba, profil, RFID) – zmena znamená inú cievku v slote. */
  const slotSig = t => (!t ? '' : t.unknown ? 'unknown' : [materialBase(t.type), String(t.sub || '').trim().toLowerCase(), String(t.color || '').toUpperCase().slice(0, 7), t.profile || '', t.uid || ''].join('|'));
  /** Názov slotu: „AMS 1·2“, „AMS HT 1“, „Externá“. */
  const slotLabel = (unit, tray) => (String(unit) === 'ext' || String(tray) === '254' ? 'Externá' : Number(unit) >= 128 ? unitLabel(unit) : `${unitLabel(unit)}·${Number(tray) + 1}`);
  /**
   * AMS vstavané v tlačiarňach s výmenou nástrojov: v MQTT majú vlastné číslo jednotky (AMS 3H 32, AMS 3P 33)
   * a plošné čísla slotov od svojho základu (Bambu Studio DevAms::GetTrayId; overené na údajoch zo skutočnej P3C).
   */
  const RACK_AMS = { 32: { name: 'AMS 3H', base: 28, slots: 9 }, 33: { name: 'AMS 3P', base: 37, slots: 7 } };
  /** Názov jednotky: „AMS 1“, „AMS HT 1“, „AMS 3P“. */
  const unitLabel = unit => (String(unit) === 'ext' ? 'Externá cievka' : RACK_AMS[Number(unit)] ? RACK_AMS[Number(unit)].name : Number(unit) >= 128 ? `AMS HT ${Number(unit) - 127}` : `AMS ${Number(unit) + 1}`);
  /** Plošné číslo slotu (ako trayNow): AMS 1–4 → 0–15, AMS 3H 28–36, AMS 3P 37–43, AMS HT 128+, externá 254. */
  const slotGlobal = (unit, tray) => {
    if (String(unit) === 'ext') return '254';
    const u = Number(unit);
    if (unit === null || unit === undefined || !Number.isFinite(u)) return null;
    if (u >= 254) return '254';
    if (u >= 128) return String(u);
    return String(RACK_AMS[u] ? RACK_AMS[u].base + Number(tray) : u * 4 + Number(tray));
  };
  /** Opak slotGlobal: { unit, tray }, externá { unit: 'ext', tray: '254' }, nič → null. */
  const slotFromGlobal = g => {
    const n = Number(g);
    if (g === null || g === undefined || g === '' || !Number.isFinite(n) || n < 0 || n === 255) return null;
    if (n === 254) return { unit: 'ext', tray: '254' };
    if (n >= 128) return { unit: String(n), tray: '0' };
    const rack = Object.keys(RACK_AMS).find(u => n >= RACK_AMS[u].base && n < RACK_AMS[u].base + RACK_AMS[u].slots);
    return rack ? { unit: rack, tray: String(n - RACK_AMS[rack].base) } : { unit: String(Math.floor(n / 4)), tray: String(n % 4) };
  };
  /**
   * Údržba podľa odpracovaných hodín. Bambu Lab udáva údržbu v mesiacoch podľa dennej tlače (Bambu Lab Wiki),
   * hodiny pri opotrebení dielov sú zo skúseností majiteľov (fórum Bambu Lab, 2025–2026) – sú to odporúčania.
   * kind 'routine' = pravidelná údržba (opakuje sa), 'wear' = diel, ktorý sa okolo tých hodín opotrebuje.
   */
  const MAINT_TASKS = [
    { key: 'axes', kind: 'routine', hours: { A: 200, def: 300 }, title: 'Čistenie a mazanie osí',
      text: { A: 'Vyčisti lineárne vedenia a premaž skrutky osi Z. Skontroluj napnutie remeňov.',
        P1X1: 'Vyčisti uhlíkové tyče (len izopropylalkoholom, nemazať) a premaž skrutky osi Z. Skontroluj napnutie remeňov.',
        def: 'Vyčisti vedenia osí podľa návodu na Bambu Lab Wiki a premaž skrutky osi Z. Skontroluj napnutie remeňov.' } },
    { key: 'nozzle', kind: 'routine', hours: { def: 500 }, title: 'Tryska a hotend – kontrola',
      text: { def: 'Skontroluj opotrebenie a upchatie trysky, silikónovú čiapočku a PTFE trubičky. Mosadznú trysku pri opotrebení vymeň (pri filamentoch s uhlíkom či sklom oveľa skôr).' } },
    { key: 'extruder', kind: 'routine', hours: { def: 1000 }, title: 'Extrudér, nožík a ventilátory',
      text: { def: 'Vyčisti ozubené kolieska extrudéra od prachu z filamentu, skontroluj nožík na filament a ventilátory hlavy (hluk, otáčky).' } },
    { key: 'hotend', kind: 'wear', hours: { def: 3000 }, title: 'Hotend a ozubenie extrudéra – opotrebenie',
      text: { def: 'Ohrev a termistor hotendu a ozubenie extrudéra vydržia podľa skúseností zhruba 2 000 – 4 000 h. Skontroluj ich a maj pripravené náhradné diely.' } },
    { key: 'belts', kind: 'wear', hours: { P1X1: 4700, def: 5000 }, title: 'Remene X/Y – výmena',
      text: { P1X1: 'Remene X/Y sa pri P1S a X1C bežne menia okolo 4 700 – 5 000 h. Skontroluj, či nie sú strapaté alebo popraskané, a maj pripravenú náhradu.',
        def: 'Remene X/Y vydržia podľa skúseností okolo 5 000 h. Skontroluj, či nie sú strapaté alebo popraskané, a maj pripravenú náhradu.' } },
    { key: 'motion', kind: 'wear', hours: { A: 5000, def: 8000 }, title: 'Ložiská, vedenia a motory X/Y',
      text: { A: 'Lineárne vedenia, ložiská a vyhrievaná podložka vydržia podľa odhadov okolo 5 000 h. Skontroluj vôľu, hluk a hladkosť pohybu.',
        def: 'Pri P1S sa okolo 8 000 – 11 000 h objavujú poruchy ložísk, kladiek a krokových motorov X/Y. Skontroluj vôľu, hluk a hladkosť pohybu.' } }
  ];
  /** Rad tlačiarne pre údržbu: A (A1, A1 mini, A2L), P1X1 (P1P, P1S, X1, X1C, X1E – uhlíkové tyče), def (ostatné). */
  function maintSeries(model) {
    const m = String(model || '');
    if (/^A/.test(m)) return 'A';
    if (/^(P1|X1)/.test(m)) return 'P1X1';
    return 'def';
  }
  function maintTasks(model) {
    const ser = maintSeries(model);
    // nezalamovať čísla („2 000 h“) – pevné medzery
    const nb = x => String(x).replace(/(\d) (\d{3})/g, '$1\u00a0$2').replace(/(\d) h\b/g, '$1\u00a0h');
    return MAINT_TASKS.map(t => ({ key: t.key, kind: t.kind, title: t.title, interval: t.hours[ser] || t.hours.def, text: nb(t.text[ser] || t.text.def) }));
  }

  /** HMS hlásenia: časť tlačiarne podľa prvého bajtu kódu a slovenský význam častých kódov. */
  const HMS_AREAS = { '03': 'pohyb a ohrev', '05': 'systém tlačiarne', '07': 'AMS', '08': 'tlačová hlava', '0C': 'kamera a AI kontrola', '12': 'AMS lite', '18': 'AMS HT', '1A': 'výmena nástrojov', '29': 'filter', '2A': 'AMS 3H', '2E': 'sušenie' };
  const HMS_TEXTS = {
    '0500_0500_0001_0031': 'Bambu Studio (alebo Bambu Suite) nie je s touto tlačiarňou kompatibilné – stiahni najnovšiu verziu z bambulab.com. Býva to aj krátke hlásenie, ktoré samo zmizne.',
    '0C00_0300_0003_000B': 'Tlačiareň kontroluje prvú vrstvu – chvíľu počkaj.',
    '0300_1200_0002_0001': 'Z tlačovej hlavy odpadol predný kryt.',
    '0500_0100_0003_0004': 'Na microSD karte je málo miesta – video a timelapse sa nenahrávajú.',
    '0500_0100_0003_0005': 'MicroSD karta je len na čítanie – video a timelapse sa nenahrávajú.',
    '0500_0100_0003_0007': 'V tlačiarni nie je microSD karta – timelapse sa nenahrá.'
  };
  // bežné priebežné hlásenia, nie problém – neupozorňovať
  const HMS_ROUTINE = ['0C00_0300_0003_000B'];
  function hmsInfo(code) {
    const c = String(code || '').toUpperCase();
    const area = HMS_AREAS[c.slice(0, 2)] || '';
    let text = HMS_TEXTS[c] || '';
    // došiel filament v AMS / AMS lite: 07uu_2s00_000x_000y
    const m = /^(07|12)(0[0-7])_2([0-3])00_000([23])_000([125])$/.exec(c);
    if (!text && m) {
      const slot = `${m[1] === '12' ? 'AMS lite' : 'AMS'} ${'ABCDEFGH'[Number(m[2])]}, slot ${Number(m[3]) + 1}`;
      const what = { '21': 'došiel filament – vlož nový.', '25': 'došiel filament a vytlačenie zvyšku zlyhalo – skontroluj, či filament neuviazol v hlave.', '31': 'došiel filament, vytláča sa zvyšok – počkaj.', '32': 'došiel filament, tlač pokračuje zo slotu s rovnakým filamentom.' }[m[4] + m[5]];
      if (what) text = `${slot}: ${what}`;
    }
    if (!text && /^0300_0D00_0001_000[3-9A]$/.test(c)) text = 'Tlačová podložka nie je správne položená – uprav ju.';
    return { code: c, area, text, routine: HMS_ROUTINE.includes(c) };
  }

  /**
   * Poradie farieb v Sklade: červené → oranžové a hnedé → žlté → zelené → modré → fialové → ružové,
   * potom biela, sivé a čierna. Ružové (aj „pink“, magenta, sakura) sú spolu, hoci tónom ležia
   * raz pri červenej a raz pri fialovej – oddelí ich svetlosť (overené na farbách z knižnice).
   */
  function colorRank(hex) {
    const n = parseInt(String(hex || '#999999').replace('#', '').slice(0, 6), 16) || 0;
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, L = (max + min) / 2;
    if (d < 0.08) return 3000 + (1 - max) * 100; // biela → sivé → čierna
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    const pink = ((h >= 342 || h < 15) && L >= 0.64) || (h >= 320 && h < 342 && L >= 0.36);
    if (pink) return 2000 + (h - 320 + 360) % 360 + (1 - L) / 10;
    return 1000 + (h + 18) % 360 + (1 - L) / 10;
  }

  /** Vzdialenosť dvoch farieb (RGB, 0–441). */
  function colorDistance(a, b) {
    const rgb = h => { const n = parseInt(String(h || '#999999').replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const x = rgb(a), y = rgb(b);
    return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2);
  }

  /**
   * Sedí cievka zo skladu s tým, čo tlačiareň o slote hlási? Cievka bez údajov (neznáma) nič nevyvracia;
   * RFID inej cievky nesedí; inak materiál a farba.
   */
  function slotMatchesSpool(t, sp) {
    if (!t || !sp || t.empty) return false;
    if (t.unknown) return true;
    if (t.uid && sp.rfid) return sp.rfid === t.uid;
    return materialBase(t.type) === materialBase(sp.material) && colorDistance(t.color, sp.colorHex) < 60;
  }

  /** Čo tlačiareň o slote hlási, slovami (do denníka). */
  const slotText = t => {
    if (!t || t.empty) return 'prázdny slot';
    if (t.unknown) return 'cievku bez údajov – nastav filament v tlačiarni alebo v Bambu Studiu';
    const sub = String(t.sub || '').replace(String(t.type || ''), '').trim();
    return [productName(materialBase(t.type), sub) || t.type, t.color ? 'farba ' + String(t.color).toUpperCase() : '', t.uid ? 'RFID' : ''].filter(Boolean).join(', ');
  };
  const isBambu = brand => String(brand || '').trim().toLowerCase() === 'bambu lab';
  /** Predvolený typ cievky pre novú cievku danej značky. */
  const defaultTareType = brand => (isBambu(brand) ? 'bambu-refill' : '');
  const tareByKey = key => SPOOL_TARES.find(t => t.key === key) || null;
  /** Typ cievky: uložený, inak podľa hmotnosti, ak je jednoznačná. */
  function tareTypeOf(spool) {
    if (!spool) return '';
    const g = Number(spool.tareWeight);
    const saved = tareByKey(spool.tareType);
    if (saved && saved.grams === g) return saved.key;
    const m = SPOOL_TARES.filter(t => t.grams === g);
    return m.length === 1 ? m[0].key : '';
  }

  const BRANDS = ['Bambu Lab', 'Prusament', 'Polymaker', 'eSun', 'Sunlu', 'Elegoo', 'Jayo', 'Fiberlogy', 'Spectrum', 'Devil Design', 'Plasty Mladeč', 'Filament PM', 'Overture', 'Kingroon', 'Iný'];

  const SUBTYPES = ['Basic', 'Matte', 'Silk', 'Silk+', 'Tough', 'HF', 'Translucent', 'Glow', 'Marble', 'Sparkle', 'Galaxy', 'Wood', 'Metal', 'CF', 'GF', 'Aero', '95A', '85A'];

  const COLOR_PRESETS = [
    ['Biela', '#F4F4F1'], ['Čierna', '#1B1B1D'], ['Sivá', '#8E9196'], ['Strieborná', '#B9BCC1'],
    ['Červená', '#D3242F'], ['Oranžová', '#F27A1A'], ['Žltá', '#F6CB1C'], ['Zelená', '#2FA84F'],
    ['Mätová', '#7FD6B4'], ['Modrá', '#1F5FC4'], ['Tyrkysová', '#1BA6B5'], ['Fialová', '#7B3FB8'],
    ['Ružová', '#EF8FB6'], ['Hnedá', '#7A4E2D'], ['Béžová', '#D9C4A0'], ['Zlatá', '#C9A34A'],
    ['Priehľadná', '#E8EEF2'], ['Olivová', '#6B7A3A']
  ];

  const DEFAULT_SETTINGS = {
    currency: 'EUR',
    theme: 'light',
    tariff: { mode: 'single', price: 0.20, high: 0.22, low: 0.15, lowWindows: '22:00-06:00' },
    laborRate: 10,
    markupPct: 40,
    failurePct: 5,
    vatEnabled: false,
    vatPct: 23,
    platformFeePct: 0,
    roundPriceTo: 0.10,
    estimateAuthor: '',   // meno pod „Pripravil“ na odhade ceny (nepovinné)
    supplyCategories: ['Magnety', 'Lepidlá', 'Svetlá', 'Kabeláž', 'Skrutky a vložky', 'Balenie', 'Iné'],
    supplyIcons: {},   // vlastná ikona kategórie: { názov: kľúč ikony }
    supplySets: [],    // zostavy doplnkov do kalkulačky: [{ id, name, items: [{ supplyId, qty, per }] }]
    lowStockDefault: 200,
    autoDeduct: true,
    autoJobPrepMin: 0,
    autoJobPostMin: 0,
    notifyFinish: true,
    notifyLowStock: true,
    notifyErrors: true,
    ffmpegPath: '',
    forecastDays: 60,
    tariffConfirmed: false, runInBackground: true,
    watchFolder: '',
    materials: null // null = použijú sa MATERIALS; po úprave sa uloží celá tabuľka
  };

  const STATE_LABELS = {
    IDLE: 'Nečinná', PREPARE: 'Príprava', SLICING: 'Príprava', RUNNING: 'Tlačí', PAUSE: 'Pozastavená',
    FINISH: 'Dokončené', FAILED: 'Zlyhalo', OFFLINE: 'Odpojená', UNKNOWN: 'Neznámy stav'
  };

  const SPEED_LEVELS = { 1: 'Tichá', 2: 'Štandard', 3: 'Športová', 4: 'Šialená' };

  function modelProfile(name) {
    return PRINTER_MODELS[name] || PRINTER_MODELS['Iný'];
  }

  function materialTable(settings) {
    const custom = settings && settings.materials;
    if (!custom) return MATERIALS;
    return Object.assign({}, MATERIALS, custom);
  }

  function materialBase(material) {
    if (!material) return 'PLA';
    const m = String(material).toUpperCase().replace(/\s+/g, '');
    const keys = Object.keys(MATERIALS);
    const exact = keys.find(k => k.toUpperCase() === m);
    if (exact) return exact;
    if (m.includes('PLA') && m.includes('CF')) return 'PLA-CF';
    if (m.includes('PETG') && m.includes('CF')) return 'PETG-CF';
    if ((m.startsWith('PA') || m.includes('NYLON')) && (m.includes('CF') || m.includes('GF'))) return 'PA-CF';
    if (m.includes('PET') && m.includes('CF')) return 'PET-CF';
    if (m.includes('PETG') || m.includes('PCTG')) return 'PETG';
    if (m.includes('PLA')) return 'PLA';
    if (m.includes('ASA')) return 'ASA';
    if (m.includes('ABS')) return 'ABS';
    if (m.includes('TPU') || m.includes('TPE')) return 'TPU';
    if (m.includes('PVA') || m.includes('BVOH')) return 'PVA';
    if (m.includes('SUP')) return 'Support';
    if (m.startsWith('PC')) return 'PC';
    if (m.startsWith('PA') || m.includes('NYLON')) return 'PA';
    return 'Iný';
  }

  /** Materiál a variant v jednom názve bez opakovania: „PLA Basic“, „PLA+“ (nie „PLA PLA+“), „PA6-CF“. */
  function productName(material, subtype) {
    const m = String(material || '').trim(), v = String(subtype || '').trim();
    if (!v) return m === 'Iný' ? '' : m;
    if (m === 'Iný' || !m) return v;
    const prefix = m.split('-')[0].toUpperCase();
    return v.toUpperCase().replace(/\s+/g, '').startsWith(prefix) ? v : m + ' ' + v;
  }

  /** Celý názov cievky: výrobca, materiál s variantom a farba. */
  function spoolTitle(s) {
    if (!s) return '';
    return [s.brand, productName(s.material, s.subtype), s.colorName].filter(Boolean).join(' ');
  }

  /** Priemerný príkon tlačiarne (W) pre daný materiál vrátane AMS. */
  function printerPowerW(printer, material, settings) {
    const prof = modelProfile(printer && printer.model);
    const mats = materialTable(settings);
    const cls = (mats[materialBase(material)] || MATERIALS.PLA).powerClass || 'PLA';
    const override = printer && printer.powerOverride && Number(printer.powerOverride[cls]);
    let w;
    if (override > 0) w = override;
    else if (prof.power[cls]) w = prof.power[cls];
    else w = (prof.power.PLA || 100) * (POWER_CLASS_FALLBACK[cls] || 1);
    const ams = AMS_TYPES[(printer && printer.amsType) || 'none'] || AMS_TYPES.none;
    const amsCount = Math.max(0, Number(printer && printer.amsCount) || (printer && printer.amsType && printer.amsType !== 'none' ? 1 : 0));
    return w + ams.working * amsCount;
  }

  /** Spôsob pripojenia: cloud = cez Bambu účet, lan = priamo v sieti, none = bez pripojenia. */
  function connectionOf(p) {
    if (!p) return 'none';
    if (p.connection) return p.connection;
    return p.ip ? 'lan' : 'none';
  }

  function defaultPrinter(model) {
    const prof = modelProfile(model || 'P1S');
    return {
      id: null, name: '', model: model || 'P1S', ip: '', serial: '', accessCode: '',
      connection: 'cloud', connect: false, cameraMode: 'auto', amsType: prof.ams || (prof.kind === 'open' ? 'AMS lite' : 'AMS'), amsCount: 1,
      purchasePrice: prof.price, lifetimeHours: prof.lifetimeHours, maintenancePerHour: 0.03,
      powerOverride: {}, plug: { type: 'none', ip: '' }, hoursOffset: 0, notes: ''
    };
  }

  // ---------- Sklad doplnkov (magnety, lepidlá, svetlá, kabeláž …) ----------
  const SUPPLY_UNITS = [['ks', 'ks'], ['g', 'g'], ['ml', 'ml'], ['m', 'm'], ['bal', 'balenie']];
  const supplyUnit = s => (s && SUPPLY_UNITS.some(u => u[0] === s.unit) ? s.unit : 'ks');
  /** Skratka jednotky za číslom: „8 ks“, „0,5 g“, „2 bal.“ */
  // len známe jednotky – neznámy text (napr. z cudzieho súboru) sa nikdy nevypíše
  const unitShort = u => (u === 'bal' ? 'bal.' : SUPPLY_UNITS.some(x => x[0] === u) ? u : 'ks');
  const supplyTitle = s => [s && s.name, s && s.variant].filter(Boolean).join(' ').trim() || 'Doplnok';
  /** Doplnok dochádza: zostatok pod nastavenou hranicou. */
  const supplyLow = s => !!s && !s.archived && Number(s.minQty) > 0 && Number(s.remaining) < Number(s.minQty);

  // ---------- Hľadanie ----------
  /** Text na porovnanie: malé písmená, bez dĺžňov a mäkčeňov, „×“ ako x, desatinná čiarka ako bodka. */
  const fold = t => String(t === undefined || t === null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x').replace(/(\d),(?=\d)/g, '$1.');
  const tight = t => t.replace(/\s*x\s*/g, 'x'); // „6x3“ nájde aj „6 × 3“
  /** Sedí každé slovo hľadania? parts = texty, v ktorých sa hľadá. Prázdne hľadanie sedí vždy. */
  function matches(parts, query) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const h = fold([].concat(parts).filter(v => v !== undefined && v !== null && v !== '').join(' ')), ht = tight(h);
    return words.every(w => h.includes(w) || ht.includes(tight(w)));
  }

  // ---------- Kódy a nákupy doplnkov ----------
  const num3 = v => Math.round((Number(v) || 0) * 1000) / 1000;
  const at = v => (v ? new Date(v).getTime() : 0) || 0;
  /** Poznámka „Kód CA001 (balenie 20 ks za 2,06 €). …“ – kód a veľkosť balenia majú vlastné políčka. Zmení s, vráti true. */
  const CODE_NOTE = /^Kód ([A-Z]{1,4}\d{2,5}) \(balenie (\d+(?:,\d+)?)[^)]*\)\.\s*/;
  function liftSupplyCode(s) {
    const m = s && !s.code && typeof s.note === 'string' ? CODE_NOTE.exec(s.note) : null;
    if (!m) return false;
    s.code = m[1];
    if (!(Number(s.packQty) > 0)) s.packQty = Number(m[2].replace(',', '.'));
    s.note = s.note.slice(m[0].length);
    return true;
  }
  /** Posledný nákup podľa dátumu, pri rovnakom dni ten neskôr zapísaný. */
  const lastPurchase = list => (list || []).slice().sort((a, b) => at(b.date) - at(a.date) || at(b.at) - at(a.at))[0] || null;
  /** Nákup mení stav, len keď je zapísaný po poslednom spočítaní („Opraviť stav“) – spočítaný stav už obsahuje všetko predtým. */
  const purchaseCounts = (s, b) => !at(s.remainingAt) || at(b.at || b.date) > at(s.remainingAt);
  /** Úprava nákupu: polia doplnku na uloženie. usePrice = cenu z nákupu použiť v kalkulácii. */
  function editPurchase(s, id, next, usePrice, now) {
    const old = (s.purchases || []).find(b => b.id === id);
    if (!old) return null;
    now = now || new Date().toISOString();
    const b = Object.assign({}, old, next, { id, at: old.at, editedAt: now });
    const out = { id: s.id, purchases: s.purchases.map(x => (x.id === id ? b : x)) };
    if (purchaseCounts(s, old)) out.remaining = Math.max(0, num3(Number(s.remaining) + (Number(b.qty) || 0) - (Number(old.qty) || 0)));
    if (usePrice && Number(b.qty) > 0 && Number(b.total) > 0) Object.assign(out, { unitPrice: b.total / b.qty, priceFromBuy: true, priceAt: now });
    return out;
  }
  /** Zmazanie nákupu. Id ostane zapísané, aby ho nevrátil starší súbor zmien z offline skladu. */
  function removePurchase(s, id, now) {
    const old = (s.purchases || []).find(b => b.id === id);
    if (!old) return null;
    now = now || new Date().toISOString();
    const rest = s.purchases.filter(b => b.id !== id);
    const out = { id: s.id, purchases: rest, removedPurchases: (s.removedPurchases || []).filter(x => x !== id).concat(id).slice(-200) };
    if (purchaseCounts(s, old)) out.remaining = Math.max(0, num3(Number(s.remaining) - (Number(old.qty) || 0)));
    // cena bola z tohto nákupu: vráti sa cena z predchádzajúceho, bez nákupov ostane doterajšia
    if (s.priceFromBuy !== false && (lastPurchase(s.purchases) || {}).id === id) {
      const prev = lastPurchase(rest.filter(b => Number(b.qty) > 0 && Number(b.total) > 0));
      Object.assign(out, prev ? { unitPrice: prev.total / prev.qty, priceFromBuy: true } : { priceFromBuy: false }, { priceAt: now });
    }
    return out;
  }

  // ---------- Zostatok originálnej cievky podľa AMS ----------
  /*
   * AMS hlási zostatok v celých percentách (pri 1 kg po 10 g). Gramy preto počíta Filamentár z tlačí a údaj z AMS
   * slúži na kontrolu: spool.amsRef = { pct, g } je bod, v ktorom platilo „AMS hlási pct, na cievke je g gramov“,
   * spool.amsPct posledný spracovaný údaj, spool.amsAt čas, keď sa zostatok naposledy opravil podľa AMS,
   * spool.ownRemaining = zostatok pozná Filamentár (z tlačí alebo váženia) skôr, než sa AMS prvý raz ozvalo.
   */
  const amsTracked = s => !!(s && s.rfid && s.syncRemain !== false);
  /** Koľko má na cievke byť podľa poklesu percent od posledného známeho bodu (null = nevie). */
  function amsEstimate(s, pct) {
    if (!s || !s.amsRef || !Number.isFinite(Number(s.amsRef.g)) || !Number.isFinite(Number(s.amsRef.pct))) return null;
    return Math.max(0, Math.round((Number(s.amsRef.g) - (Number(s.amsRef.pct) - pct) / 100 * (Number(s.netWeight) || 1000)) * 10) / 10);
  }
  /** Zostatok zadal človek (váženie, úprava, import): od tejto chvíle sa údaj z AMS porovnáva s ním. */
  function amsRebase(s) {
    if (s && Number.isFinite(Number(s.amsPct)) && s.amsPct !== null && s.amsPct !== undefined) s.amsRef = { pct: Number(s.amsPct), g: Number(s.remaining) || 0 };
    else if (s) { delete s.amsRef; s.ownRemaining = true; } // AMS sa ešte neozvalo: prvý údaj sa priradí k tejto hodnote
  }
  /** Zostatok sa po čase „when“ opravil podľa AMS, takže spotreba spred neho je v ňom už započítaná. */
  const amsCovers = (s, when) => amsTracked(s) && at(s.amsAt) > 0 && at(s.amsAt) >= at(when);

  return {
    PRINTER_MODELS, AMS_TYPES, MATERIALS, SPOOL_TARES, defaultTareType, tareByKey, tareTypeOf, isBambu, slotSig, slotLabel, unitLabel, slotGlobal, slotFromGlobal, RACK_AMS, slotText, hmsInfo, colorDistance, slotMatchesSpool, colorRank, maintTasks, maintSeries, BRANDS, SUBTYPES, COLOR_PRESETS,
    DEFAULT_SETTINGS, STATE_LABELS, SPEED_LEVELS,
    modelProfile, materialTable, materialBase, printerPowerW, defaultPrinter, connectionOf, productName, spoolTitle,
    SUPPLY_UNITS, supplyUnit, unitShort, supplyTitle, supplyLow,
    fold, matches,
    liftSupplyCode, lastPurchase, purchaseCounts, editPurchase, removePurchase,
    amsTracked, amsEstimate, amsRebase, amsCovers
  };
});
