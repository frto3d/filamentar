/*
 * Testy jadra bez Electronu: výpočet nákladov, čítanie 3MF/G-kódu,
 * MQTT pripojenie proti simulovanej tlačiarni, kamera (port 6000) a záznam tlače.
 * Spustenie: node test/core.test.js
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const tls = require('tls');
const JSZip = require('jszip');

const models = require('../src/shared/models');
const calc = require('../src/shared/calc');
const parsers = require('../src/shared/parsers');

let passed = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); passed++; results.push('  ok  ' + name); }
  catch (e) { results.push('  FAIL ' + name + '\n       ' + (e.stack || e).toString().split('\n').slice(0, 9).join('\n       ')); process.exitCode = 1; }
}
const close = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

(async () => {
  await test('cena zadaná ručne: za kus, spolu, DPH, pod nákladmi a v nacenení', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { failurePct: 0, laborRate: 0, roundPriceTo: 0.10 });
    const job = pricing => ({ pieces: 3, quantity: 3, timeMin: 0, filaments: [{ material: 'PLA', grams: 100, pricePerKg: 20 }], pricing });
    const calcJob = (pricing, st) => calc.computeJob(job(pricing), { settings: Object.assign({}, settings, st || {}) });
    let r = calcJob({ mode: 'manual', manual: 1.25, basis: 'piece' });
    assert.strictEqual(r.pricingMode, 'manual');
    close(r.piecePrice, 1.25); close(r.priceGross, 3.75); close(r.cost, 2); close(r.profit, 1.75); close(r.markup, 0.875, 1e-9);
    r = calcJob({ mode: 'manual', manual: 10, basis: 'total' });
    assert.strictEqual(r.priceGross, 10, 'suma spolu ostane presne, bez zaokrúhlenia na 10 centov');
    close(r.piecePrice, 3.33);
    r = calcJob({ mode: 'manual', manual: 1, basis: 'total' });
    close(r.profit, -1, 1e-9);
    r = calcJob({ mode: 'manual', manual: '', basis: 'piece' });
    assert.strictEqual(r.priceGross, 0);
    r = calcJob({ mode: 'manual', manual: 12.3, basis: 'total' }, { vatEnabled: true, vatPct: 23 });
    close(r.priceGross, 12.3); close(r.vat, 2.3); close(r.profit, 8);
    // zmena počtu kusov: cena za kus drží kus, cena spolu drží sumu
    const j = job({ mode: 'manual', manual: 10, basis: 'total' }); j.pieces = 5;
    close(calc.computeJob(j, { settings }).piecePrice, 2);
    // v nacenení má ručnú cenu len jedna vec, ostatné idú spoločnou prirážkou
    const q = { pricing: { mode: 'markup' }, overrides: { markupPct: 50 }, sharedExtras: [{ name: 'Obálka', cost: 0.5 }],
      items: [Object.assign(job({ mode: 'manual', manual: 5, basis: 'total' }), { ownPricing: true }), job({ mode: 'markup' })] };
    const R = calc.computeQuote(q, () => ({ settings }));
    close(R.items[0].r.priceGross, 5); close(R.items[1].r.priceGross, 3); close(R.priceGross, 8.5); close(R.profit, 4);
  });

  // ---------- Sloty AMS ----------
  await test('sloty AMS 3P (P3C) a AMS 3H: čísla, názvy, obsadenosť a aktívny slot', () => {
    const { summarize } = require('../src/main/bambu');
    // plošné čísla tam a späť
    [['0', '0', '0'], ['3', '3', '15'], ['32', '0', '28'], ['32', '8', '36'], ['33', '0', '37'], ['33', '6', '43'], ['128', '0', '128'], ['ext', '254', '254']].forEach(([u, t, g]) => {
      assert.strictEqual(models.slotGlobal(u, t), g);
      assert.deepStrictEqual(models.slotFromGlobal(g), { unit: u, tray: t });
    });
    assert.strictEqual(models.slotFromGlobal('255'), null);
    assert.strictEqual(models.slotFromGlobal(null), null);
    assert.strictEqual(models.slotLabel('33', '6'), 'AMS 3P·7');
    assert.strictEqual(models.slotLabel('32', '0'), 'AMS 3H·1');
    assert.strictEqual(models.slotLabel('1', '2'), 'AMS 2·3');
    assert.strictEqual(models.slotLabel('129', '0'), 'AMS HT 2');
    // P3C: jednotka 33, tray_now je len číslo slotu v nej, bity obsadenosti od 37
    const tray = (id, c) => ({ id: String(id), tray_type: c ? 'PLA' : '', tray_color: c ? c + 'FF' : '' });
    const bits = (2 ** 37 + 2 ** 38 + 2 ** 41 + 2 ** 42).toString(16);
    const p3c = extra => summarize({ print: Object.assign({ gcode_state: 'RUNNING', ams: { tray_now: '4', tray_exist_bits: bits,
      ams: [{ id: '33', humidity_raw: '27', temp: '33.0', tray: [tray(0, 'FF0000'), tray(1), tray(2, '00FF00'), tray(3), tray(4, '0000FF'), tray(5, 'FFFFFF'), tray(6)] }] } }, extra || {}) });
    const st = p3c();
    assert.strictEqual(st.ams[0].trays.length, 7);
    assert.strictEqual(st.trayNow, '41', 'slot 5 v AMS 3P');
    assert.deepStrictEqual(st.ams[0].trays.map(t => t.empty), [false, false, true, true, false, false, true]);
    assert.strictEqual(st.ams[0].trays[1].unknown, true, 'v slote je cievka, tlačiareň ju nepozná');
    assert.strictEqual(p3c({ device: { extruder: { info: [{ snow: (33 << 8) | 5 }] } } }).trayNow, '42', 'presný slot z extruder.info');
    assert.strictEqual(p3c({ device: { extruder: { info: [{ snow: 0xFFFF }] } } }).trayNow, '41');
    assert.strictEqual(p3c({ mapping: [0x2103, 65535] }).mapping[0].tray, '3');
    // bežné AMS bez zmeny
    const ams1 = summarize({ print: { ams: { tray_now: '3', tray_exist_bits: '9', ams: [{ id: '0', tray: [tray(0, 'FF0000'), tray(1), tray(2), tray(3)] }] } } });
    assert.strictEqual(ams1.trayNow, '3');
    assert.deepStrictEqual(ams1.ams[0].trays.map(t => t.empty), [false, true, true, false]);
    // záznam tlače páruje slot rovnako
    const { trayIndex, slotKey } = require('../src/main/tracker');
    assert.strictEqual(trayIndex(st)['41'].color, '#0000FF');
    assert.strictEqual(slotKey('33', '4'), '41');
    assert.strictEqual(slotKey('ext', '254'), null, 'externá cievka má kľúč len cez trayIndex');
  });

  // ---------- Výpočet ----------
  await test('výpočet nákladov – ručne overený príklad', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { tariff: { mode: 'single', price: 0.20 }, laborRate: 12, markupPct: 50, failurePct: 10, vatEnabled: true, vatPct: 23, platformFeePct: 0, roundPriceTo: 0 });
    const printer = Object.assign(models.defaultPrinter('P1S'), { id: 'p1', purchasePrice: 600, lifetimeHours: 6000, maintenancePerHour: 0.02, amsType: 'AMS', amsCount: 1 });
    const spools = [{ id: 's1', material: 'PLA', price: 20, netWeight: 1000, remaining: 800 }, { id: 's2', material: 'PLA', price: 30, netWeight: 1000, remaining: 50 }];
    const job = { timeMin: 120, filaments: [{ spoolId: 's1', grams: 100 }, { spoolId: 's2', grams: 60 }], purgeG: 20, quantity: 4, runs: 1, prepMin: 10, postMin: 5, extras: [{ name: 'magnety', cost: 0.1, per: 'piece' }, { name: 'krabica', cost: 0.5, per: 'job' }] };
    const r = calc.computeJob(job, { settings, printer, spools });
    // filament 2.00 + 1.80 = 3.80; purge 20 g × (3.80/160) = 0.475
    // energia (105 + 5.8) W × 2 h = 0.2216 kWh × 0.20 = 0.04432
    // stroj 600/6000 × 2 = 0.20 + 0.04 = 0.24
    const base = 3.8 + 0.475 + 0.04432 + 0.24;
    const failure = base * 0.1 / 0.9;
    const labor = (10 + 5 * 4) / 60 * 12; // 6.00
    const extras = 0.1 * 4 + 0.5;          // 0.90
    const cost = base + failure + labor + extras;
    close(r.material, 4.275); close(r.energy, 0.04); close(r.machine, 0.24);
    close(r.labor, 6); close(r.extras, 0.9); close(r.cost, cost);
    close(r.energyKWh, 0.2216, 0.0001);
    close(r.priceGross, cost * 1.5 * 1.23, 0.02);
    close(r.costPerPiece, cost / 4);
    assert.ok(r.warnings.some(w => w.type === 'stock' && w.spoolId === 's2'), 'chýba upozornenie na nedostatok filamentu');
  });

  await test('kalkulačka: počet kusov a kusov na dosku, cena za gram, náklad na 1 g', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { markupPct: 40, failurePct: 0, laborRate: 0, platformFeePct: 0, vatEnabled: false, roundPriceTo: 0.01 });
    const base = { timeMin: 60, filaments: [{ material: 'PLA', grams: 50, pricePerKg: 20 }], quantity: 2 };
    // staré záznamy: kusov na doske × počet tlačí
    const old = calc.computeJob(Object.assign({ runs: 3 }, base), { settings });
    assert.strictEqual(old.totalPieces, 6); assert.strictEqual(old.runs, 3); assert.strictEqual(old.plates, 3);
    close(old.grams, 150);
    assert.strictEqual(calc.jobScale({ quantity: 2, runs: 3 }), 3);
    // nové: 3 kusy, na dosku sa zmestia 2 → 1,5 dosky (2 tlače), filament a čas úmerne
    const nw = calc.computeJob(Object.assign({ pieces: 3, runs: 9 }, base), { settings });
    assert.strictEqual(nw.totalPieces, 3); close(nw.runs, 1.5); assert.strictEqual(nw.plates, 2);
    close(nw.grams, 75); close(nw.hours, 1.5); close(nw.material, 1.5);
    assert.strictEqual(calc.jobScale({ quantity: 2, pieces: 3 }), 1.5);
    close(nw.priceGross, nw.cost * 1.4, 0.03);
    close(nw.costPerGram, nw.cost / 75, 0.0001);
    // cena za gram: 0,10 €/g × 75 g = 7,50 €
    const pg = calc.computeJob(Object.assign({ pieces: 3, pricing: { mode: 'perGram', perGram: 0.1 } }, base), { settings });
    assert.strictEqual(pg.pricingMode, 'perGram');
    close(pg.priceGross, 7.5, 0.03); close(pg.piecePrice, 2.5); close(pg.pricePerGram, 0.1, 0.001);
    close(pg.profit, 7.5 - pg.cost, 0.03);
    assert.ok(!pg.warnings.some(w => w.type === 'perGram'));
    const low = calc.computeJob(Object.assign({ pieces: 3, pricing: { mode: 'perGram', perGram: 0.01 } }, base), { settings });
    assert.ok(low.warnings.some(w => w.type === 'perGram'), 'chýba upozornenie, že cena nepokryje náklady');
    // prirážka 0 % = len náklady
    const zero = calc.computeJob(Object.assign({ pieces: 1, overrides: { markupPct: 0 } }, base), { settings });
    close(zero.priceGross, zero.cost, 0.011);
  });

  await test('nacenenie viacerých vecí: spoločná cena, vlastná cena pri veci, balenie raz', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { markupPct: 10, failurePct: 0, laborRate: 0, platformFeePct: 0, vatEnabled: false, roundPriceTo: 0.01 });
    const ctxFor = () => ({ settings });
    const item = (name, grams, pieces, quantity, extra) => Object.assign({ name, timeMin: 0, filaments: [{ material: 'PLA', grams, pricePerKg: 20 }], pieces, quantity }, extra || {});
    const q = {
      pricing: { mode: 'markup' }, overrides: { markupPct: 40, failurePct: 0 },
      sharedExtras: [{ name: 'Obálka a balenie', cost: 2.5 }, { name: '', cost: 0 }],
      items: [item('Držiak', 50, 2, 1), item('Háčik', 10, 4, 4), item('Logo', 40, 1, 1, { ownPricing: true, pricing: { mode: 'perGram', perGram: 0.1 } })]
    };
    const R = calc.computeQuote(q, ctxFor);
    assert.strictEqual(R.count, 3); assert.ok(calc.isQuote(q)); assert.ok(!calc.isQuote(item('x', 1, 1, 1)));
    // Držiak: 2 dosky × 50 g × 0,02 €/g = 2,00 € náklady, spoločných 40 % → 2,80 €
    close(R.items[0].r.cost, 2); close(R.items[0].r.priceGross, 2.8, 0.011); assert.strictEqual(R.items[0].r.plates, 2);
    // Háčik: 4 ks na 1 doske, 10 g → 0,20 € → 0,28 €
    close(R.items[1].r.cost, 0.2); close(R.items[1].r.priceGross, 0.28, 0.011); assert.strictEqual(R.items[1].r.plates, 1);
    // Logo: vlastná cena 0,10 €/g × 40 g = 4,00 € (spoločná prirážka sa ho netýka)
    close(R.items[2].r.priceGross, 4, 0.011); assert.strictEqual(R.items[2].r.pricingMode, 'perGram');
    // balenie raz, bez prirážky; prázdny doplnok sa ignoruje
    assert.strictEqual(R.shared.length, 1); close(R.sharedCost, 2.5);
    close(R.priceGross, 2.8 + 0.28 + 4 + 2.5, 0.02);
    close(R.cost, 2 + 0.2 + 0.8 + 2.5, 0.011);
    close(R.profit, 0.8 + 0.08 + 3.2, 0.03, 'balenie nie je navyše');
    assert.strictEqual(R.totalPieces, 7); close(R.grams, 100 + 10 + 40);
    close(R.breakdown.find(b => b.key === 'extras').value, 2.5);
    // spoločná cena za gram platí pre všetky veci bez vlastnej ceny
    const g = calc.computeQuote(Object.assign({}, q, { pricing: { mode: 'perGram', perGram: 0.05 } }), ctxFor);
    close(g.items[0].r.priceGross, 5, 0.011); close(g.items[1].r.priceGross, 0.52, 0.001, 'zaokrúhlené nahor za kus: 0,13 × 4'); close(g.items[2].r.priceGross, 4, 0.011);
    // spoločná rezerva na zlyhanie sa prenesie na každú vec, vlastná sadzba práce ostane
    const qi = calc.quoteItemJob({ overrides: { markupPct: 40, failurePct: 5 } }, { overrides: { laborRate: 12, markupPct: 99 } });
    assert.deepStrictEqual(qi.overrides, { laborRate: 12, markupPct: 40, failurePct: 5 });
    const qo = calc.quoteItemJob({ overrides: { markupPct: 40 } }, { ownPricing: true, pricing: { mode: 'markup' }, overrides: { markupPct: 99 } });
    assert.strictEqual(qo.overrides.markupPct, 99);
    // jedna vec = rovnaký výsledok ako obyčajný záznam
    const one = calc.computeQuote({ overrides: { markupPct: 40 }, items: [item('A', 30, 3, 2)] }, ctxFor);
    const plain = calc.computeJob(Object.assign(item('A', 30, 3, 2), { overrides: { markupPct: 40 } }), { settings });
    close(one.priceGross, plain.priceGross); close(one.piecePrice, plain.piecePrice); close(one.cost, plain.cost);
    // súhrn na uloženie bez kópií vecí
    const sum = calc.quoteSummary(R);
    assert.ok(!sum.items[0].item && sum.items[0].priceGross > 0);
    assert.doesNotThrow(() => JSON.stringify(sum));
  });

  await test('doplnky zo skladu: cena za jednotku, spotreba, odpočet a vrátenie', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { markupPct: 0, failurePct: 0, laborRate: 0, platformFeePct: 0, vatEnabled: false, roundPriceTo: 0.01 });
    close(calc.extraCost({ supplyId: 'd1', qty: 0.5, unitPrice: 0.145 }), 0.0725, 1e-9);
    close(calc.extraCost({ name: 'Stuha', cost: 2 }), 2);
    close(calc.extraCost({ supplyId: 'd1', cost: 1.5 }), 1.5, 1e-9, 'bez množstva platí uložená cena');
    const job = { timeMin: 0, pieces: 4, quantity: 2, filaments: [{ material: 'PLA', grams: 0 }], extras: [
      { name: 'Magnet 6 × 3 mm', supplyId: 'd1', qty: 2, unit: 'ks', unitPrice: 0.1, cost: 0.2, per: 'piece' },
      { name: 'Lepidlo', supplyId: 'd2', qty: 3, unit: 'g', unitPrice: 0.2, cost: 0.6, per: 'job' },
      { name: 'Stuha', cost: 0.5, per: 'job' },
      { name: 'Magnet znova', supplyId: 'd1', qty: 1, unitPrice: 0.1, per: 'job' }
    ] };
    const r = calc.computeJob(job, { settings });
    close(r.extras, 2 * 0.1 * 4 + 3 * 0.2 + 0.5 + 0.1, 1e-9);
    assert.strictEqual(calc.jobPieces(job), 4);
    assert.deepStrictEqual(calc.supplyUsage(job), [{ supplyId: 'd1', qty: 9 }, { supplyId: 'd2', qty: 3 }], 'ručne zadaný doplnok sa neodpočítava, rovnaký doplnok sa sčíta');
    const d = { supplies: [{ id: 'd1', remaining: 20 }, { id: 'd2', remaining: 2 }] };
    const done = calc.deductSupplies(d, job);
    assert.strictEqual(d.supplies[0].remaining, 11);
    assert.strictEqual(d.supplies[1].remaining, 0, 'zostatok neklesne pod nulu');
    assert.strictEqual(done.length, 2);
    calc.restoreSupplies(d, [{ supplyId: 'd1', qty: 9 }, { supplyId: 'x', qty: 5 }]);
    assert.strictEqual(d.supplies[0].remaining, 20);
    // doplnok zo skladu za celé nacenenie: množstvo × cena, raz a bez prirážky
    const q = calc.computeQuote({ overrides: { markupPct: 50 }, sharedExtras: [{ name: 'Obálka C5', supplyId: 'd3', qty: 2, unitPrice: 0.13, cost: 0.26 }], items: [{ name: 'A', timeMin: 0, filaments: [{ material: 'PLA', grams: 10, pricePerKg: 20 }], pieces: 1, quantity: 1 }] }, () => ({ settings }));
    close(q.sharedCost, 0.26); assert.strictEqual(q.shared[0].supplyId, 'd3');
    // dochádza: zostatok pod hranicou
    assert.ok(models.supplyLow({ remaining: 4, minQty: 10 }));
    assert.ok(!models.supplyLow({ remaining: 4, minQty: 0 }) && !models.supplyLow({ remaining: 10, minQty: 10 }));
    assert.strictEqual(models.supplyTitle({ name: 'Neodymový magnet', variant: '6 × 3 mm' }), 'Neodymový magnet 6 × 3 mm');
    assert.strictEqual(models.unitShort('bal'), 'bal.');
    assert.ok(models.DEFAULT_SETTINGS.supplyCategories.includes('Magnety'));
  });

  await test('dvojtarifa – podiel nízkej tarify', () => {
    const f = calc.lowTariffFraction('2026-01-10T20:00:00', 4, '22:00-06:00');
    close(f, 0.5, 0.01);
    const s = { tariff: { mode: 'dual', high: 0.30, low: 0.10, lowWindows: '22:00-06:00' } };
    close(calc.electricityPrice(s, '2026-01-10T20:00:00', 4).price, 0.20, 0.005);
  });

  await test('zaokrúhlenie ceny za kus a poplatok platformy', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { markupPct: 0, failurePct: 0, laborRate: 0, platformFeePct: 10, vatEnabled: false, roundPriceTo: 0.5 });
    const r = calc.computeJob({ timeMin: 0, filaments: [{ material: 'PLA', grams: 100, pricePerKg: 20 }], quantity: 1 }, { settings, printer: null });
    // náklad 2.00 → /0.9 = 2.222 → zaokrúhlené nahor na 2.50
    close(r.piecePrice, 2.5); close(r.platformFee, 0.25); close(r.profit, 0.25);
  });

  await test('materiály a príkon podľa modelu', () => {
    assert.strictEqual(models.materialBase('PLA Basic'), 'PLA');
    assert.strictEqual(models.materialBase('PETG HF'), 'PETG');
    assert.strictEqual(models.materialBase('PA6-CF'), 'PA-CF');
    assert.strictEqual(models.materialBase('ASA'), 'ASA');
    const a1 = Object.assign(models.defaultPrinter('A1'), { amsType: 'none' });
    assert.strictEqual(models.printerPowerW(a1, 'PLA'), 95);
    assert.strictEqual(models.printerPowerW(a1, 'PETG'), 95); // fallback na PLA
    const h2d = Object.assign(models.defaultPrinter('H2D'), { amsType: 'none' });
    assert.strictEqual(models.printerPowerW(h2d, 'PC'), 395);
    const p3c = models.defaultPrinter('P3C');
    assert.strictEqual(p3c.amsType, 'AMS 3P'); assert.strictEqual(models.modelProfile('P3C').tools, 7); assert.strictEqual(models.modelProfile('H3C').tools, 9);
    const ov = Object.assign(models.defaultPrinter('P1S'), { amsType: 'none', powerOverride: { PLA: 90 } });
    assert.strictEqual(models.printerPowerW(ov, 'PLA'), 90);
  });

  // ---------- Parsery ----------
  const sliceInfo = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header><header_item key="X-BBL-Client-Version" value="02.03.00.70"/></header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="4823"/>
    <metadata key="weight" value="18.46"/>
    <metadata key="printer_model_id" value="C12"/>
    <object identify_id="1" name="Držiak.stl" skipped="false"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#FF0000" used_m="4.823" used_g="14.21"/>
    <filament id="3" tray_info_idx="GFA00" type="PLA" color="#FFFFFFFF" used_m="1.432" used_g="4.25"/>
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <metadata key="prediction" value="600"/>
    <metadata key="weight" value="3.1"/>
    <filament id="2" type="PETG" color="#00AA00" used_m="1" used_g="3.1"/>
  </plate>
</config>`;
  const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8CFC0F01F0005000201A5A2E8D80000000049454E44AE426082', 'hex');
  const zip = new JSZip();
  zip.file('3D/3dmodel.model', '<model><metadata name="Application">BambuStudio-02.03.00.70</metadata><metadata name="Title">Držiak na slúchadlá</metadata></model>');
  zip.file('Metadata/slice_info.config', sliceInfo);
  zip.file('Metadata/plate_1.png', png);
  zip.file('Metadata/plate_1.gcode', ['; HEADER_BLOCK_START', '; total layer number: 5', 'M83', 'G1 X0 E2 ; purge', 'M73 L1', 'G1 X1 Y1 E10', 'G1 E-.8', 'G1 E.8', 'M73 L2', 'G1 X1 E10', 'M73 L3', 'G1 X1 E10',
    'M620 S2A', 'T2', 'M621 S2A', 'G1 E5 ; preplach', 'M73 L4', 'G1 X1 E10', 'M73 L5', 'G1 X1 E10', ''].join('\n'));
  const buf3mf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(path.join(__dirname, 'sample.gcode.3mf'), buf3mf);

  await test('čítanie .gcode.3mf (slice_info, viac dosiek, náhľad)', async () => {
    const r = await parsers.parse3mf(buf3mf);
    assert.ok(r.sliced);
    assert.strictEqual(r.plates.length, 2);
    assert.strictEqual(r.plates[0].timeS, 4823);
    close(r.plates[0].weightG, 18.46);
    assert.strictEqual(r.plates[0].filaments[1].color, '#FFFFFF');
    assert.strictEqual(r.plates[0].filaments[1].id, 3);
    assert.ok(r.plates[0].thumbnail && r.plates[0].thumbnail.length === png.length);
    assert.strictEqual(r.projectName, 'Držiak na slúchadlá');
  });

  await test('nenarezaný projekt vráti zrozumiteľnú správu', async () => {
    const z = new JSZip();
    z.file('3D/3dmodel.model', '<model/>');
    z.file('Metadata/project_settings.config', JSON.stringify({ filament_type: ['PLA', 'PETG'], filament_colour: ['#112233', '#445566'] }));
    const r = await parsers.parse3mf(await z.generateAsync({ type: 'nodebuffer' }));
    assert.strictEqual(r.sliced, false);
    assert.ok(/Exportovať/.test(r.message));
    assert.strictEqual(r.projectFilaments.length, 2);
  });

  await test('G-kód – Bambu Studio hlavička', () => {
    const head = `; HEADER_BLOCK_START
; BambuStudio 02.03.00.70
; model printing time: 1h 2m 5s; total estimated time: 1h 10m 30s
; total layer number: 120
; total filament length [mm] : 5000.12,1200.00
; total filament weight [g] : 14.91,3.58
; HEADER_BLOCK_END
; filament_type = PLA;PETG
; filament_colour = #FF8800;#000000
`;
    const r = parsers.parseGcodeText(head, '');
    assert.strictEqual(r.timeS, 4230);
    assert.strictEqual(r.filaments.length, 2);
    close(r.weightG, 18.49);
    assert.strictEqual(r.filaments[1].type, 'PETG');
    assert.strictEqual(r.slicer, 'Bambu Studio');
  });

  await test('G-kód – PrusaSlicer/Orca a Cura', () => {
    const prusa = parsers.parseGcodeText('; generated by PrusaSlicer 2.8.0\n', '; filament used [g] = 23.45\n; estimated printing time (normal mode) = 2h 3m 4s\n; filament_type = PETG\n');
    assert.strictEqual(prusa.timeS, 7384); close(prusa.weightG, 23.45); assert.strictEqual(prusa.filaments[0].type, 'PETG');
    const cura = parsers.parseGcodeText(';FLAVOR:Marlin\n;TIME:3600\n;Filament used: 2m\n;Generated with Cura_SteamEngine 5.7.0\n', '');
    assert.strictEqual(cura.timeS, 3600); close(cura.weightG, 5.96, 0.05);
  });

  // ---------- MQTT proti simulovanej tlačiarni ----------
  const { Aedes } = require('aedes');
  const broker = await Aedes.createBroker();
  const SERIAL = '01P00A000000001';
  broker.authenticate = (client, user, pass, cb) => cb(null, user === 'bblp' && String(pass) === '12345678');
  const received = [];
  broker.on('publish', (packet, client) => { if (client && packet.topic === `device/${SERIAL}/request`) received.push(JSON.parse(packet.payload.toString())); });
  const certs = { key: fs.readFileSync(path.join(__dirname, 'certs/key.pem')), cert: fs.readFileSync(path.join(__dirname, 'certs/cert.pem')) };
  const mqttServer = tls.createServer(certs, broker.handle);
  await new Promise(r => mqttServer.listen(18883, r));
  const pub = (obj) => broker.publish({ topic: `device/${SERIAL}/report`, payload: Buffer.from(JSON.stringify(obj)), qos: 0, retain: false }, () => {});

  // MQTT knižnica ide na port 8883 – presmerujeme cez náhradu adresy
  const { PrinterConnection, testConnection } = require('../src/main/bambu');

  await test('MQTT – zlý prístupový kód', async () => {
    const r = await testConnection({ ip: '127.0.0.1', mqttPort: 18883, serial: SERIAL, accessCode: 'zly' }, 6000);
    assert.strictEqual(r.ok, false);
    assert.ok(/prístup|kód/i.test(r.message), r.message);
  });

  await test('MQTT – pripojenie, pushall, zlučovanie zmien, príkazy', async () => {
    const conn = new PrinterConnection({ id: 'p1', ip: '127.0.0.1', mqttPort: 18883, serial: SERIAL, accessCode: '12345678' });
    const updates = [];
    conn.on('update', s => updates.push(s));
    await new Promise((res, rej) => { conn.on('status', s => { if (s.status === 'connected') res(); if (s.status === 'error') rej(new Error(s.error)); }); conn.connect(); });
    await new Promise(r => setTimeout(r, 200));
    assert.ok(received.some(m => m.pushing && m.pushing.command === 'pushall'), 'pushall neodišiel');
    pub({ print: { command: 'push_status', gcode_state: 'RUNNING', mc_percent: 10, nozzle_temper: 219.5, nozzle_target_temper: 220, bed_temper: 55, subtask_name: 'Test', layer_num: 3, total_layer_num: 100,
      ams: { tray_now: '1', ams: [{ id: '0', humidity: '4', temp: '24.1', tray: [{ id: '0', tray_type: 'PLA', tray_color: 'FF0000FF', remain: 80, tray_uuid: 'ABCDEF0123456789ABCDEF0123456789', tray_weight: '1000' }, { id: '1', tray_type: 'PETG', tray_color: '00FF00FF', remain: -1 }, { id: '2' }, { id: '3' }] }] } } });
    await new Promise(r => setTimeout(r, 150));
    pub({ print: { command: 'push_status', mc_percent: 42 } }); // P1/A1 posiela len zmenu
    await new Promise(r => setTimeout(r, 150));
    const last = updates[updates.length - 1];
    assert.strictEqual(last.percent, 42);
    assert.strictEqual(last.gcodeState, 'RUNNING');
    assert.strictEqual(last.nozzle.cur, 219.5);
    assert.strictEqual(last.ams[0].trays[0].color, '#FF0000');
    assert.strictEqual(last.ams[0].trays[2].empty, true);
    assert.strictEqual(last.trayNow, '1');
    conn.command('pause'); conn.command('light', true); conn.command('speed', 3);
    await new Promise(r => setTimeout(r, 200));
    assert.ok(received.some(m => m.print && m.print.command === 'pause' && m.print.param === ''));
    assert.ok(received.some(m => m.system && m.system.command === 'ledctrl' && m.system.led_mode === 'on'));
    assert.ok(received.some(m => m.print && m.print.command === 'print_speed' && m.print.param === '3'));
    // odpovede: na príkaz Bambu Studia/Handy (iné sequence_id) nereagovať, na vlastný áno
    const results = [];
    conn.on('commandResult', r => results.push(r));
    pub({ system: { command: 'ledctrl', led_node: 'column_light', sequence_id: '20015', result: 'fail', reason: 'did not find the valid led: column_light' } });
    pub({ print: { command: 'gcode_line', sequence_id: '20016', result: 'fail', reason: 'x' } });
    pub({ system: { command: 'ledctrl', result: 'fail' } });
    const own = received.filter(m => m.system && m.system.command === 'ledctrl').pop().system.sequence_id;
    pub({ system: { command: 'ledctrl', led_node: 'chamber_light', sequence_id: own, result: 'fail', reason: 'denied' } });
    await new Promise(r => setTimeout(r, 200));
    assert.deepStrictEqual(results.map(r => r.reason), ['denied']);
    pub({ system: { command: 'ledctrl', sequence_id: own, result: 'fail' } }); // tá istá odpoveď druhý raz
    await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(results.length, 1);
    conn.disconnect();
  });

  await test('H2D – zbalené teploty trysiek', () => {
    const { summarize } = require('../src/main/bambu');
    const s = summarize({ print: { device: { extruder: { info: [{ id: 0, temp: (220 << 16) | 215 }, { id: 1, temp: (0 << 16) | 38 }] }, bed: { info: { temp: (60 << 16) | 59 } } } } });
    assert.strictEqual(s.nozzle.cur, 215); assert.strictEqual(s.nozzle.target, 220);
    assert.strictEqual(s.nozzle2.cur, 38); assert.strictEqual(s.bed.cur, 59);
  });

  await test('AMS: priebežné správy sa zlučujú po slotoch, holý slot je prázdny, tray_exist_bits', () => {
    const { summarize, mergeStatus } = require('../src/main/bambu');
    const tray = (id, color, extra) => Object.assign({ id: String(id), tray_type: 'PLA', tray_sub_brands: 'PLA Basic', tray_color: color, remain: 80, tray_info_idx: 'GFA00', tag_uid: '0000000000000000', tray_uuid: '00000000000000000000000000000000' }, extra || {});
    const raw = { print: {} };
    // celý stav (odpoveď na pushall)
    assert.strictEqual(mergeStatus(raw.print, { command: 'push_status', msg: 0, ams: { tray_exist_bits: 'f', tray_now: '255', ams: [{ id: '0', humidity: '5', tray: [tray(0, '000000FF'), tray(1, 'FFFFFFFF'), tray(2, 'C12E1FFF'), tray(3, '1F5FC4FF')] }] } }), true);
    // A1 pošle len zmenený slot a len niektoré polia – ostatné sloty aj polia ostanú
    assert.strictEqual(mergeStatus(raw.print, { command: 'push_status', msg: 1, ams: { ams: [{ id: '0', tray: [{ id: '2', tray_color: '00AE42FF', tray_uuid: 'AABBCCDDEEFF00112233445566778899' }] }] } }), false);
    let st = summarize(raw);
    assert.deepStrictEqual(st.ams[0].trays.map(t => t.color), ['#000000', '#FFFFFF', '#00AE42', '#1F5FC4']);
    assert.strictEqual(st.ams[0].trays[2].type, 'PLA'); assert.strictEqual(st.ams[0].trays[2].uid, 'AABBCCDDEEFF00112233445566778899');
    assert.strictEqual(st.ams[0].humidity, 5, 'údaje jednotky ostanú');
    // vybratá cievka: holý { id } a zmenené obsadené sloty
    mergeStatus(raw.print, { command: 'push_status', msg: 1, ams: { tray_exist_bits: 'b', ams: [{ id: '0', tray: [{ id: '2' }] }] } });
    st = summarize(raw);
    assert.strictEqual(st.ams[0].trays[2].empty, true); assert.strictEqual(st.ams[0].trays[2].color, null);
    assert.strictEqual(st.ams[0].trays[0].empty, false);
    // vložená cievka bez RFID, ktorú tlačiareň ešte nepozná
    mergeStatus(raw.print, { command: 'push_status', msg: 1, ams: { tray_exist_bits: 'f' } });
    st = summarize(raw);
    assert.strictEqual(st.ams[0].trays[2].unknown, true); assert.strictEqual(st.ams[0].trays[2].empty, false);
    assert.strictEqual(models.slotSig(st.ams[0].trays[2]), 'unknown');
    // slot so starými údajmi, ktorý tlačiareň hlási ako neobsadený
    mergeStatus(raw.print, { command: 'push_status', msg: 1, ams: { tray_exist_bits: '7' } });
    st = summarize(raw);
    assert.strictEqual(st.ams[0].trays[3].empty, true, 'bit 3 = 0'); assert.strictEqual(st.ams[0].trays[3].type, '');
    // externá cievka vybratá
    mergeStatus(raw.print, { command: 'push_status', msg: 0, vt_tray: { id: '254', tray_type: 'PETG', tray_color: 'FF0000FF' } });
    mergeStatus(raw.print, { command: 'push_status', msg: 1, vt_tray: { id: '254' } });
    assert.strictEqual(summarize(raw).vt.empty, true);
  });

  await test('Obnoviť: vypýta celý stav a povie, či tlačiareň odpovedala; po zmene AMS si ho vypýta sama', async () => {
    const { PrinterConnection } = require('../src/main/bambu');
    const sent = [];
    const conn = new PrinterConnection({ id: 'x', serial: 'S', connection: 'cloud' });
    conn.status = 'connected';
    conn.client = { connected: true, publish: (topic, body) => sent.push(JSON.parse(body)), end() {} };
    const feed = obj => conn._onMessage(Buffer.from(JSON.stringify({ print: Object.assign({ command: 'push_status' }, obj) })));
    let r = conn.refresh(300);
    setTimeout(() => feed({ msg: 0, ams: { tray_exist_bits: '1', ams: [] } }), 50);
    r = await r;
    assert.deepStrictEqual(r, { ok: true, full: true });
    assert.ok(sent.some(m => m.pushing && m.pushing.command === 'pushall'));
    r = await conn.refresh(300);
    assert.deepStrictEqual(r, { ok: true, full: false }, 'cez cloud neprišla odpoveď');
    // zmena obsadených slotov v priebežnej správe → naplánované vyžiadanie celého stavu
    feed({ msg: 1, ams: { tray_exist_bits: '3' } });
    assert.ok(conn._amsTimer, 'naplánované');
    clearTimeout(conn._amsTimer); conn._amsTimer = null;
    feed({ msg: 1, ams: { tray_exist_bits: '3' } });
    assert.ok(!conn._amsTimer, 'bez zmeny nič');
    conn.client = null; conn.disconnect();
  });

  await test('AMS: cievka bez údajov v slote, kontrola po ustálení aj bez ďalšej správy, záznam do denníka', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1'), { name: 'Jednotka' }));
    const red = store.upsert('spools', { code: 'F-010', brand: 'Sunlu', material: 'PLA', colorHex: '#D00000', status: 'active', remaining: 700, ams: { printerId: printer.id, unit: '0', tray: '1' } });
    const logs = [];
    const tr = new JobTracker({ store, log: (p, m) => logs.push(m), readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const state = trays => ({ gcodeState: 'IDLE', ams: [{ id: '0', trays }], vt: null });
    const age = () => tr.slotSeen.forEach(v => { v.since -= 60000; });
    const trays = [{ id: '0', empty: true }, { id: '1', empty: false, type: 'PLA', sub: '', color: '#D00000', remain: -1, uid: '' }];
    tr.syncAms(printer, state(trays)); age(); tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', red.id).ams.tray, '1');
    // červenú vybral, vložil cievku, o ktorej tlačiareň nič nevie
    trays[1] = { id: '1', empty: false, unknown: true, type: '', color: null, remain: -1, uid: '' };
    tr.syncAms(printer, state(trays));
    assert.ok(logs.some(m => /AMS 1·2: tlačiareň hlási cievku bez údajov/.test(m)), logs.join(' / '));
    assert.ok(tr.slotTimers.get(printer.id), 'kontrola naplánovaná aj bez ďalšej správy');
    age(); tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', red.id).ams, null, 'staré priradenie zrušené');
    // ručne priradená k neznámej cievke, potom ju nastaví v tlačiarni → priradenie ostane
    store.upsert('spools', Object.assign(store.get('spools', red.id), { ams: { printerId: printer.id, unit: '0', tray: '1', sig: 'unknown' } }));
    trays[1] = { id: '1', empty: false, type: 'PLA', sub: '', color: '#D00000', remain: -1, uid: '' };
    tr.syncAms(printer, state(trays)); age(); tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', red.id).ams.tray, '1');
    assert.notStrictEqual(store.get('spools', red.id).ams.sig, 'unknown');
    clearTimeout(tr.slotTimers.get(printer.id));
  });

  await test('AMS: ručne nastavený slot má prednosť pred RFID štítkom, pripomenutie pri zmene a po reštarte', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1'), { name: 'Jednotka' }));
    const white = store.upsert('spools', { code: 'F-020', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorHex: '#FFFFFF', status: 'empty', remaining: 0, netWeight: 1000, rfid: 'TAGWHITE', syncRemain: true });
    const red = store.upsert('spools', { code: 'F-065', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorHex: '#C12E1F', status: 'active', remaining: 800, netWeight: 1000 });
    const notes = [], logs = [];
    const tr = new JobTracker({ store, notify: (t, b) => { if (/^AMS/.test(t)) notes.push(b); }, log: (p, m) => logs.push(m), readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const whiteTray = { id: '3', empty: false, type: 'PLA', sub: 'PLA Basic', color: '#FFFFFF', remain: 90, uid: 'TAGWHITE', weight: 1000 };
    const st = t3 => ({ gcodeState: 'IDLE', ams: [{ id: '0', trays: [{ id: '0', empty: true }, { id: '1', empty: true }, { id: '2', empty: true }, t3] }], vt: null });
    const age = () => tr.slotSeen.forEach(v => { v.since -= 60000; });
    const sigW = models.slotSig(whiteTray);
    // používateľ potvrdil: v slote 4 je F-065 (na cievke so štítkom bielej)
    store.upsert('spools', Object.assign(store.get('spools', red.id), { ams: { printerId: printer.id, unit: '0', tray: '3', since: new Date().toISOString(), sig: sigW, manual: true, printerSig: sigW, ackAt: new Date().toISOString() } }));
    tr.syncAms(printer, st(whiteTray)); age(); tr.syncAms(printer, st(whiteTray));
    assert.ok(store.get('spools', red.id).ams && store.get('spools', red.id).ams.manual, 'ručné nastavenie ostáva');
    assert.ok(!store.get('spools', white.id).ams, 'biela sa podľa štítka nepriradí');
    assert.strictEqual(store.get('spools', white.id).remaining, 0, 'zostatok bielej sa z AMS nepreberá');
    assert.deepStrictEqual(store.get('printers', printer.id).amsConflict || {}, {});
    assert.strictEqual(notes.length, 0);
    assert.strictEqual(tr.matchSpoolForTray(printer.id, { unit: '0', tray: '3', uid: 'TAGWHITE' }).id, red.id, 'spotreba ide na ručne nastavenú');
    // po reštarte tlačiarne stále hlási bielu → pripomenutie
    tr.syncAms(printer, st(whiteTray), { back: true });
    let c = store.get('printers', printer.id).amsConflict['0|3'];
    assert.ok(c && c.reason === 'restart', JSON.stringify(c));
    assert.strictEqual(notes.length, 1); assert.ok(/AMS 1·4: tlačiareň hlási PLA Basic, farba #FFFFFF, RFID, ručne je nastavená F-065/.test(notes[0]), notes[0]);
    tr.syncAms(printer, st(whiteTray), { back: true });
    assert.strictEqual(notes.length, 1, 'bez opakovania, kým neodpovie');
    // Ponechať → ticho
    tr.resolveConflict(printer.id, '0|3', 'keep');
    assert.deepStrictEqual(store.get('printers', printer.id).amsConflict, {});
    age(); tr.syncAms(printer, st(whiteTray));
    assert.strictEqual(notes.length, 1, notes.join(' // '));
    // tlačiareň začne hlásiť niečo iné (napr. zmena v Bambu Studiu) → po ustálení pripomenutie
    const green = Object.assign({}, whiteTray, { uid: '', color: '#00AE42', remain: -1 });
    tr.syncAms(printer, st(green));
    assert.strictEqual(notes.length, 1, 'až po ustálení');
    age(); tr.syncAms(printer, st(green));
    c = store.get('printers', printer.id).amsConflict['0|3'];
    assert.ok(c && c.reason === 'change');
    assert.strictEqual(notes.length, 2);
    // Prevziať z tlačiarne → ručné nastavenie zrušené
    tr.resolveConflict(printer.id, '0|3', 'printer');
    assert.strictEqual(store.get('spools', red.id).ams, null);
    // tlačiareň hlási to isté ako cievka → ručné nastavenie sa samo zmení na bežné
    const redTray = Object.assign({}, whiteTray, { uid: '', color: '#C12E1F', remain: -1 });
    store.upsert('spools', Object.assign(store.get('spools', red.id), { ams: { printerId: printer.id, unit: '0', tray: '3', sig: sigW, manual: true, printerSig: sigW } }));
    tr.syncAms(printer, st(redTray)); age(); tr.syncAms(printer, st(redTray));
    assert.ok(store.get('spools', red.id).ams && !store.get('spools', red.id).ams.manual, 'už bežné priradenie');
    // bežný slot: tlačiareň hlási farbu, ktorú v sklade nemáš → dá vedieť
    const before = notes.length;
    const blue = Object.assign({}, whiteTray, { id: '0', uid: '', color: '#1F5FC4', remain: -1 });
    const st2 = { gcodeState: 'IDLE', ams: [{ id: '0', trays: [blue, { id: '1', empty: true }, { id: '2', empty: true }, redTray] }], vt: null };
    tr.syncAms(printer, st2); age(); tr.syncAms(printer, st2);
    assert.strictEqual(notes.length, before + 1);
    assert.ok(/AMS 1·1: tlačiareň hlási PLA Basic, farba #1F5FC4 – v sklade taká cievka nie je/.test(notes[notes.length - 1]), notes[notes.length - 1]);
    tr.syncAms(printer, st2);
    assert.strictEqual(notes.length, before + 1, 'raz');
    clearTimeout(tr.slotTimers.get(printer.id));
  });

  await test('Sklad podľa farby: ružové spolu za fialovými, neutrálne na konci', () => {
    const cols = [['Pink', '#F55A74'], ['Red', '#C12E1F'], ['Sakura Pink', '#E8AFCF'], ['Purple', '#5E43B7'], ['Hot Pink', '#F5547C'], ['Ružová', '#F7ADA6'], ['Magenta', '#EC008C'],
      ['Orange', '#FF6A13'], ['Black', '#000000'], ['White', '#FFFFFF'], ['Blue', '#0A2989'], ['Crimson', '#DC143C'], ['Green', '#00AE42'], ['Grey', '#8E9089']];
    const order = cols.slice().sort((a, b) => models.colorRank(a[1]) - models.colorRank(b[1])).map(x => x[0]);
    assert.deepStrictEqual(order, ['Crimson', 'Red', 'Orange', 'Green', 'Blue', 'Purple', 'Magenta', 'Sakura Pink', 'Hot Pink', 'Pink', 'Ružová', 'White', 'Grey', 'Black']);
  });

  await test('externá cievka: vir_slot (novší firmvér) aj vt_tray, priebežná zmena', () => {
    const { summarize, mergeStatus } = require('../src/main/bambu');
    const raw = { print: {} };
    mergeStatus(raw.print, { msg: 0, vir_slot: [{ id: '255', tray_type: 'PLA', tray_color: 'F55A74FF', remain: -1 }, { id: '254', tray_type: '', tray_color: '00000000' }] });
    let vt = summarize(raw).vt;
    assert.strictEqual(vt.empty, false); assert.strictEqual(vt.color, '#F55A74');
    mergeStatus(raw.print, { msg: 1, vir_slot: [{ id: '255', tray_color: '00AE42FF' }] });
    vt = summarize(raw).vt;
    assert.strictEqual(vt.color, '#00AE42'); assert.strictEqual(vt.type, 'PLA');
    assert.strictEqual(summarize({ print: { vt_tray: { id: '254', tray_type: 'PETG', tray_color: '112233FF' } } }).vt.color, '#112233');
  });

  await test('A1 mini bez AMS: spotreba na externú cievku, aj keď farba v projekte je iná', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1 mini'), { name: 'Malá', connection: 'cloud', serial: 'M1' }));
    const ext = store.upsert('spools', { code: 'F-030', material: 'PLA', colorHex: '#F55A74', remaining: 500, status: 'active', ams: { printerId: printer.id, unit: 'ext', tray: '254' } });
    const tr = new JobTracker({ store, notify: () => {}, log: () => {}, readPlug: async () => null,
      fetchCloudInfo: async () => ({ taskId: 1, weightG: 12, timeS: 600, filaments: [{ type: 'PLA', color: '#00FF00', usedG: 12, unit: null, tray: null }] }), fetchImage: async () => null });
    const st = gs => ({ gcodeState: gs, percent: gs === 'FINISH' ? 100 : 40, subtaskName: 'Háčik', trayNow: '255', ams: [], vt: { id: '254', empty: false, type: 'PLA', color: '#F55A74', remain: -1 } });
    await tr.handleUpdate(printer, st('IDLE'));
    await tr.handleUpdate(printer, st('RUNNING'));
    await tr.handleUpdate(printer, st('FINISH'));
    const job = store.data.jobs[0];
    assert.strictEqual(job.filaments[0].spoolId, ext.id);
    assert.strictEqual(job.filaments[0].colorHex, '#F55A74');
    assert.strictEqual(store.get('spools', ext.id).remaining, 488);
  });

  await test('viacfarebná tlač: farby po vrstvách – pri zmene farby nový pás, spodné vrstvy ostávajú', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1'), { name: 'Jednotka', connection: 'lan' }));
    const tr = new JobTracker({ store, notify: () => {}, log: () => {}, readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const trays = [{ id: '0', empty: false, type: 'PLA', color: '#FFFFFF', remain: -1 }, { id: '1', empty: false, type: 'PLA', color: '#D00000', remain: -1 }, { id: '2', empty: true }, { id: '3', empty: false, type: 'PLA', color: '#000000', remain: -1 }];
    const st = (layer, tray, gs) => ({ gcodeState: gs || 'RUNNING', percent: layer, layer, totalLayers: 100, trayNow: tray, subtaskName: 'Vlajka', ams: [{ id: '0', trays }] });
    await tr.handleUpdate(printer, st(0, '0', 'IDLE'));
    for (let l = 1; l <= 30; l++) await tr.handleUpdate(printer, st(l, '0'));     // biela 1–30
    for (let l = 31; l <= 60; l++) await tr.handleUpdate(printer, st(l, '1'));    // červená 31–60
    // vrstva 61: chvíľu biela (výmena), väčšinu času čierna
    await tr.handleUpdate(printer, st(61, '0'));
    const act = store.data.runtime.active[printer.id];
    act.lastTick = Date.now() - 30000;
    await tr.handleUpdate(printer, st(61, '3'));
    await tr.handleUpdate(printer, st(62, '3'));
    const live = tr.colorBands(act, st(62, '3'), printer);
    assert.deepStrictEqual(live.map(b => b.color), ['#FFFFFF', '#D00000', '#000000']);
    assert.deepStrictEqual(live.map(b => b.from), [0, 0.3, 0.6]);
    await tr.handleUpdate(printer, Object.assign(st(100, '3', 'FINISH'), { percent: 100 }));
    const job = store.data.jobs[0];
    assert.deepStrictEqual(job.colorBands.map(b => b.color), ['#FFFFFF', '#D00000', '#000000']);
    // jednofarebná tlač: bez pásov v zázname
    await tr.handleUpdate(printer, st(1, '0'));
    await tr.handleUpdate(printer, st(2, '0'));
    await tr.handleUpdate(printer, Object.assign(st(100, '0', 'FINISH'), { subtaskName: 'Vlajka', percent: 100 }));
    assert.strictEqual(store.data.jobs.find(j => j !== job && j.colorBands), undefined);
  });

  await test('údržba podľa hodín: blíži sa, je čas, po „Hotovo“ znova o interval; vyššia životnosť P1S/X1C', () => {
    assert.strictEqual(models.modelProfile('P1S').lifetimeHours, 8000);
    assert.strictEqual(models.modelProfile('X1C').lifetimeHours, 8000);
    assert.strictEqual(models.modelProfile('A1 mini').lifetimeHours, 4000);
    const at = (model, h, maintenance) => Object.fromEntries(calc.maintenancePlan({ model, maintenance }, h).map(t => [t.key, t]));
    let m = at('A1', 190);
    assert.strictEqual(m.axes.status, 'soon'); assert.strictEqual(m.axes.due, 200); assert.strictEqual(m.axes.left, 10);
    assert.ok(/lineárne vedenia/.test(m.axes.text));
    m = at('A1', 205); assert.strictEqual(m.axes.status, 'due');
    m = at('A1', 205, { axes: { hours: 205 } }); assert.strictEqual(m.axes.status, 'ok'); assert.strictEqual(m.axes.due, 405);
    m = at('P1S', 4600);
    assert.strictEqual(m.hotend.status, 'due', 'opotrebenie dielu sa ukáže aj keď je prekročené');
    assert.strictEqual(m.belts.status, 'soon'); assert.strictEqual(m.belts.due, 4700);
    assert.ok(/uhlíkové tyče/.test(m.axes.text));
    m = at('P1S', 5600, { belts: { hours: 4800 }, hotend: { hours: 3100 } });
    assert.strictEqual(m.belts.due, 9500); assert.strictEqual(m.hotend.due, 6100);
    m = at('H2D', 100); assert.strictEqual(m.belts.due, 5000); assert.strictEqual(m.motion.due, 8000);
  });

  await test('externá cievka bez RFID: 0 % = nevie, nenastavená farba, ručne nastavená cievka má prednosť', () => {
    const { summarize } = require('../src/main/bambu');
    let vt = summarize({ print: { vt_tray: { id: '254', tray_type: 'PLA', tray_color: 'F7ADA6FF', remain: 0 } } }).vt;
    assert.strictEqual(vt.remain, -1); assert.strictEqual(vt.color, '#F7ADA6');
    vt = summarize({ print: { vt_tray: { id: '254', tray_type: 'PLA', tray_color: '00000000', remain: 0 } } }).vt;
    assert.strictEqual(vt.color, null, '00000000 = farba nenastavená');
    const ams = summarize({ print: { ams: { ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_color: 'FFFFFFFF', remain: 0, tray_uuid: '0'.repeat(32) }, { id: '1', tray_type: 'PLA', tray_color: 'FFFFFFFF', remain: 0, tray_uuid: 'A'.repeat(32) }] }] } } }).ams[0].trays;
    assert.strictEqual(ams[0].remain, -1, 'bez RFID'); assert.strictEqual(ams[1].remain, 0, 'RFID: naozaj 0 %');
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1 mini'), { name: 'Malá' }));
    const sig = models.slotSig({ type: 'PLA', color: '#FFFFFF' });
    const pink = store.upsert('spools', { code: 'F-066', brand: 'Gembird', material: 'PLA', colorHex: '#F7ADA6', remaining: 800, status: 'active', ams: { printerId: printer.id, unit: 'ext', tray: '254', sig, manual: true, printerSig: sig } });
    const notes = [];
    const tr = new JobTracker({ store, notify: (t, b) => { if (/^AMS/.test(t)) notes.push(b); }, log: () => {}, readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const st = { gcodeState: 'IDLE', ams: [], vt: { id: '254', empty: false, type: 'PLA', color: '#FFFFFF', remain: -1, uid: '' } };
    tr.syncAms(printer, st); tr.slotSeen.forEach(v => { v.since -= 60000; }); tr.syncAms(printer, st);
    assert.ok(store.get('spools', pink.id).ams && store.get('spools', pink.id).ams.manual);
    assert.strictEqual(tr.matchSpoolForTray(printer.id, { unit: 'ext', tray: '254' }).id, pink.id);
    assert.strictEqual(notes.length, 0);
    clearTimeout(tr.slotTimers.get(printer.id));
  });

  await test('výška vrstvy: z nastavení v 3MF, z hlavičky G-kódu, z Bambu cloudu (sliceCfg aj profil)', async () => {
    const z = new JSZip();
    z.file('Metadata/slice_info.config', sliceInfo);
    z.file('Metadata/project_settings.config', JSON.stringify({ layer_height: '0.16', initial_layer_print_height: '0.2', filament_type: ['PLA'] }));
    let r = await parsers.parse3mf(await z.generateAsync({ type: 'nodebuffer' }));
    assert.strictEqual(r.layerHeight, 0.16); assert.strictEqual(r.firstLayerHeight, 0.2);
    const z2 = new JSZip();
    z2.file('Metadata/plate_1.gcode', ['; HEADER_BLOCK_START', '; total estimated time: 1h 2m', '; total filament weight [g] : 12.5', '; HEADER_BLOCK_END', 'G1 X1 E1', '; CONFIG_BLOCK_START', '; layer_height = 0.12', '; initial_layer_print_height = 0.2', '; filament_type = PLA', '; CONFIG_BLOCK_END', ''].join('\n'));
    r = await parsers.parse3mf(await z2.generateAsync({ type: 'nodebuffer' }));
    assert.strictEqual(r.layerHeight, 0.12);
    const { BambuCloud } = require('../src/main/cloud');
    const c = Object.create(BambuCloud.prototype);
    assert.deepStrictEqual(await c.layerHeightOf({ sliceCfg: '{"layer_height":"0.2","initial_layer_print_height":"0.2"}' }), { layerHeight: 0.2, firstLayerHeight: 0.2 });
    const asked = [];
    c.request = async (m, pth) => { asked.push(pth); return { json: { context: { configs: [{ name: 'project_settings.config', url: 'https://s3.example/ps.config' }] } } }; };
    c.fetch = async url => ({ ok: true, text: async () => JSON.stringify({ layer_height: '0.08', initial_layer_print_height: '0.2' }) });
    assert.deepStrictEqual(await c.layerHeightOf({ profileId: 351, modelId: 'US48e' }), { layerHeight: 0.08, firstLayerHeight: 0.2 });
    assert.strictEqual(asked[0], '/v1/iot-service/api/user/profile/351?model_id=US48e');
    c.request = async () => ({ json: { code: 1, message: 'not found' } });
    assert.strictEqual(await c.layerHeightOf({ profileId: 1 }), null, 'bez nastavení – nič');
  });

  await test('sloty filamentov: plošné číslo z cloudu, tabuľka z tlačiarne (mapping), P2S s nulovými amsId/slotId', async () => {
    const { BambuCloud } = require('../src/main/cloud');
    const c = Object.create(BambuCloud.prototype);
    c.layerHeightOf = async () => null;
    c.tasks = async () => [{ id: 77, title: 'Test farieb_plate_2', deviceId: 'P2', startTime: new Date().toISOString(), weight: 22, costTime: 5640,
      amsDetailMapping: [
        { ams: 3, amsId: 0, slotId: 0, targetColor: '000000FF', targetFilamentType: 'PLA', weight: 18 },
        { ams: 0, amsId: 0, slotId: 0, targetColor: 'C12E1FFF', targetFilamentType: 'PLA', weight: 3.5 },
        { ams: 16, targetColor: 'FFFFFFFF', targetFilamentType: 'PETG', weight: 0.5 },
        { ams: 255, targetColor: 'FF0000FF', targetFilamentType: 'PLA', weight: 0 }] }];
    const info = await c.printInfo({ serial: 'P2' }, { name: 'Test farieb_plate_2', startedAt: Date.now(), taskIds: ['77'] });
    assert.deepStrictEqual(info.filaments.map(f => [f.id, f.unit, f.tray]), [[1, '0', '3'], [2, '0', '0'], [3, '128', '0']]);
    const { summarize } = require('../src/main/bambu');
    assert.deepStrictEqual(summarize({ print: { mapping: [65535, 259, 3, 65280] } }).mapping, [null, { unit: '1', tray: '3' }, { unit: '0', tray: '3' }, { unit: 'ext', tray: '254' }]);
    // tlačiareň: filament 1 zo slotu 4, filament 2 zo slotu 2 (cloud tvrdí slot 1)
    const fils = [{ id: 1, of: 2, unit: '0', tray: '3' }, { id: 2, of: 2, unit: '0', tray: '0' }];
    const r = calc.resolveSlots(fils, [{ unit: '0', tray: '3' }, { unit: '0', tray: '1' }]);
    assert.deepStrictEqual(r.map(f => f.unit + '|' + f.tray), ['0|3', '0|1']);
    // iný počet položiek: slot z cloudu ostáva, ak ho tlačiareň používa
    assert.deepStrictEqual(calc.resolveSlots([{ id: 1, of: 4, unit: '0', tray: '3' }], [null, { unit: '0', tray: '3' }]).map(f => f.tray), ['3']);
    // jeden filament, tlačiareň jediný slot
    assert.deepStrictEqual(calc.resolveSlots([{ id: 1, of: 3, unit: '0', tray: '0' }], [null, null, { unit: '0', tray: '2' }]).map(f => f.tray), ['2']);
    assert.strictEqual(calc.resolveSlots(fils, null), fils);
  });

  await test('živý odpočet: cievka, z ktorej sa tlačí; originálna cievka bez „Update remaining capacity“ sa odpočíta', async () => {
    const { summarize } = require('../src/main/bambu');
    const tray = { id: 0, tray_type: 'PLA', tray_uuid: 'ABCD0000000000000000000000000001', remain: 100, tray_color: '000000FF' };
    const on = summarize({ print: { home_flag: 0x80 | 0x1, ams: { ams: [{ id: 0, tray: [tray] }] } } });
    assert.strictEqual(on.remainTracking, true); assert.strictEqual(on.ams[0].trays[0].remain, 100);
    const off = summarize({ print: { home_flag: -1066934785 & ~0x80, ams: { ams: [{ id: 0, tray: [tray] }] } } });
    assert.strictEqual(off.remainTracking, false); assert.strictEqual(off.ams[0].trays[0].remain, -1, 'bez „Update remaining capacity“ percentá AMS neplatia');
    const none = summarize({ print: { ams: { ams: [{ id: 0, tray: [tray] }] } } });
    assert.strictEqual(none.remainTracking, null); assert.strictEqual(none.ams[0].trays[0].remain, 100);

    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P2S'), { name: 'P2S', connection: 'lan', ip: '1.2.3.4', serial: 'P2', accessCode: 'x' }));
    const black = store.upsert('spools', { code: 'F-036', brand: 'Bambu Lab', material: 'PLA', subtype: 'Matte', colorHex: '#1B1B1D', netWeight: 1000, remaining: 1000, price: 20, rfid: 'ABCD0000000000000000000000000036', status: 'active', ams: { printerId: printer.id, unit: '0', tray: '3' } });
    const red = store.upsert('spools', { code: 'F-021', brand: 'Bambu Lab', material: 'PLA', subtype: 'Matte', colorHex: '#C12E1F', netWeight: 1000, remaining: 600, price: 20, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '0' } });
    const tracker = new JobTracker({ store, notify: () => {}, log: () => {}, readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const st = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, subtaskName: 'Test farieb_plate_2', startTime: null, gcodeFile: '', trayNow: '3', remainTracking: false,
      ams: [{ id: '0', trays: [
        { id: '0', empty: false, type: 'PLA', color: '#C12E1F', remain: -1, uid: '', weight: 1000 },
        { id: '1', empty: true }, { id: '2', empty: true },
        { id: '3', empty: false, type: 'PLA', color: '#1B1B1D', remain: -1, uid: 'ABCD0000000000000000000000000036', weight: 1000 }] }], vt: null }, extra || {});
    tracker.syncAms(printer, st('IDLE'));
    assert.strictEqual(store.get('spools', black.id).remaining, 1000);
    await tracker.handleUpdate(printer, st('RUNNING'));
    const act = store.data.runtime.active[printer.id];
    act.slice = { v: 2, source: 'cloud', timeS: 5640, weightG: 21.5, filaments: [
      { id: 1, of: 2, type: 'PLA', color: '#000000', usedG: 18, unit: '0', tray: '3' },
      { id: 2, of: 2, type: 'PLA', color: '#C12E1F', usedG: 3.5, unit: '0', tray: '0' }] };
    act.sliceTried = true;
    act.lastTick = Date.now() - 60000;
    const run = st('RUNNING', { percent: 24 });
    await tracker.handleUpdate(printer, run);
    // počas tlače: z čiernej (slot 4) 24 % z 18 g, z červenej (na rad príde neskôr, slot z cloudu) 24 % z 3,5 g
    const use = tracker.liveUse(printer, act, run, calc.sliceProgress(act.slice, run, null));
    assert.deepStrictEqual(use.map(u => [u.spoolId, u.grams, u.deduct]), [[black.id, 4.3, true], [red.id, 0.8, true]]);
    assert.strictEqual(store.get('spools', black.id).remaining, 1000, 'počas tlače sa do skladu nezapisuje');
    // aj keď zostatok počíta aj AMS (zapnuté „Update remaining capacity“), gramy odpočítava Filamentár
    const tracked = tracker.liveUse(printer, act, Object.assign({}, run, { remainTracking: true }), calc.sliceProgress(act.slice, run, null));
    assert.deepStrictEqual(tracked.map(u => u.deduct), [true, true]);
    // vypnutý odpočet zo skladu: nič sa neodpočíta ani naživo
    store.data.settings.autoDeduct = false;
    assert.deepStrictEqual(tracker.liveUse(printer, act, run, calc.sliceProgress(act.slice, run, null)).map(u => u.deduct), [false, false]);
    store.data.settings.autoDeduct = true;
    // neskôr sa tlačí aj červenou zo slotu 1
    act.lastTick = Date.now() - 30000;
    await tracker.handleUpdate(printer, st('RUNNING', { percent: 90, trayNow: '0' }));
    // koniec: obe cievky po gramoch (AMS percentá nepočíta)
    await tracker.handleUpdate(printer, st('FINISH', { percent: 100 }));
    assert.strictEqual(store.get('spools', black.id).remaining, 982);
    assert.strictEqual(store.get('spools', red.id).remaining, 596.5);
    assert.strictEqual(store.data.jobs[0].filaments[0].spoolId, black.id);
    // ďalšia správa z AMS (stále 100 % / –1) zostatok neprepíše späť na 1 000 g
    tracker.syncAms(printer, st('IDLE'));
    assert.strictEqual(store.get('spools', black.id).remaining, 982);

    // A1 mini bez AMS: cievka na držiaku (externá), ručne nastavená
    const mini = store.upsert('printers', Object.assign(models.defaultPrinter('A1 mini'), { name: 'A1 mini', connection: 'lan', ip: '1.2.3.5', serial: 'M1', accessCode: 'x', amsType: 'none' }));
    const pink = store.upsert('spools', { code: 'F-066', brand: 'Gembird', material: 'PLA', subtype: 'Basic', colorHex: '#F4A6C6', netWeight: 1000, remaining: 700, price: 15, status: 'active', ams: { printerId: mini.id, unit: 'ext', tray: '254', manual: true } });
    const ms = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, subtaskName: 'Klip', startTime: null, gcodeFile: '', trayNow: '254', ams: [],
      vt: { id: '254', empty: false, type: 'PLA', color: null, remain: -1, uid: '' } }, extra || {});
    await tracker.handleUpdate(mini, ms('RUNNING'));
    const a2 = store.data.runtime.active[mini.id];
    a2.slice = { v: 2, source: 'cloud', timeS: 1800, weightG: 10, filaments: [{ id: 1, of: 1, type: 'PLA', color: '#FF8FB1', usedG: 10, unit: null, tray: null }] };
    a2.sliceTried = true; a2.lastTick = Date.now() - 60000;
    const mrun = ms('RUNNING', { percent: 50 });
    await tracker.handleUpdate(mini, mrun);
    assert.deepStrictEqual(tracker.liveUse(mini, a2, mrun, calc.sliceProgress(a2.slice, mrun, null)).map(u => [u.spoolId, u.grams, u.deduct]), [[pink.id, 5, true]]);
    await tracker.handleUpdate(mini, ms('FINISH', { percent: 100 }));
    assert.strictEqual(store.get('spools', pink.id).remaining, 690);
  });

  // ---------- Kamera ----------
  await test('kamera P1/A1 – prihlásenie a skladanie JPEG snímok', async () => {
    const { JpegStream } = require('../src/main/camera');
    let authOk = false;
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(5000, 7), Buffer.from([0xFF, 0xD9])]);
    const srv = tls.createServer(certs, sock => {
      sock.once('data', d => {
        authOk = d.length === 80 && d.readUInt32LE(0) === 0x40 && d.readUInt32LE(4) === 0x3000 && d.toString('ascii', 16, 20) === 'bblp' && d.toString('ascii', 48, 56) === '12345678';
        const hdr = Buffer.alloc(16); hdr.writeUInt32LE(jpeg.length, 0); hdr.writeUInt32LE(1, 8);
        const all = Buffer.concat([hdr, jpeg, hdr, jpeg]);
        // pošli po kúskoch ako skutočná tlačiareň
        let i = 0; const iv = setInterval(() => { sock.write(all.subarray(i, i + 1500)); i += 1500; if (i >= all.length) clearInterval(iv); }, 2);
      });
    });
    await new Promise(r => srv.listen(16000, r));
    const tlsLib = require('tls'); const orig = tlsLib.connect;
    tlsLib.connect = (opts, cb) => orig(Object.assign({}, opts, { port: 16000 }), cb);
    const cam = new JpegStream('127.0.0.1', '12345678');
    const frames = [];
    await new Promise(res => { cam.on('frame', f => { frames.push(f); if (frames.length === 2) res(); }); cam.start(); setTimeout(res, 3000); });
    cam.stop(); tlsLib.connect = orig; srv.close();
    assert.ok(authOk, 'prihlasovací paket nesedí');
    assert.strictEqual(frames.length, 2);
    assert.strictEqual(frames[0].length, jpeg.length);
  });

  // ---------- Záznam tlače ----------
  await test('záznam tlače – štart, sloty AMS, koniec, odpočet a náklady', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'));
    const store = new Store(dir); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P1S'), { name: 'P1S', connection: 'lan', ip: '1.2.3.4', serial: SERIAL, accessCode: 'x', plug: { type: 'shelly2', ip: 'x' } }));
    const red = store.upsert('spools', { brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Červená', colorHex: '#FF0000', netWeight: 1000, remaining: 800, price: 20, rfid: 'ABCDEF0123456789ABCDEF0123456789', status: 'active' });
    const green = store.upsert('spools', { brand: 'Sunlu', material: 'PETG', colorName: 'Zelená', colorHex: '#00FF00', netWeight: 1000, remaining: 500, price: 18, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '1' } });
    let plugKWh = 10.0;
    const notes = [];
    const tracker = new JobTracker({
      store, notify: (t, b) => notes.push(t + ' ' + b),
      readPlug: async () => ({ powerW: 100, totalKWh: plugKWh }),
      fetchPrintFile: async () => ({ ok: true, buffer: buf3mf }),
      parse3mf: b => parsers.parse3mf(b), makeThumb: () => 'data:image/png;base64,xx'
    });
    const st = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, subtaskName: 'Test', startTime: null, gcodeFile: '/data/Metadata/plate_1.gcode', trayNow: '0',
      ams: [{ id: '0', trays: [
        { id: '0', empty: false, type: 'PLA', color: '#FF0000', remain: 80, uid: 'ABCDEF0123456789ABCDEF0123456789', weight: 1000 },
        { id: '1', empty: false, type: 'PETG', color: '#00FF00', remain: -1, uid: '', weight: 1000 },
        { id: '2', empty: true }, { id: '3', empty: true }] }], vt: null }, extra || {});
    await tracker.handleUpdate(printer, st('IDLE'));
    tracker.syncAms(printer, st('IDLE'));
    assert.strictEqual(store.get('spools', red.id).remaining, 800, 'RFID cievka sa má zosynchronizovať na 80 % z 1000 g');
    const redAms = store.get('spools', red.id).ams;
    assert.deepStrictEqual([redAms.printerId, redAms.unit, redAms.tray], [printer.id, '0', '0']);
    assert.ok(redAms.since && redAms.sig, 'priradenie si pamätá čas a stav slotu');
    await tracker.handleUpdate(printer, st('PREPARE'));
    const act = store.data.runtime.active[printer.id];
    assert.ok(act && act.plugStartKWh === 10);
    act.startedAt -= 80 * 60 * 1000; // tlač trvala 80 min
    await tracker.loadSlice(printer, act);
    assert.ok(act.slice && act.slice.weightG > 18);
    act.lastTick = Date.now() - 60000; await tracker.handleUpdate(printer, st('RUNNING', { percent: 50, trayNow: '0' }));
    act.lastTick = Date.now() - 30000; await tracker.handleUpdate(printer, st('RUNNING', { percent: 90, trayNow: '1' }));
    plugKWh = 10.15;
    await tracker.handleUpdate(printer, st('FINISH', { percent: 100 }));
    const job = store.data.jobs[0];
    assert.ok(job, 'záznam nevznikol');
    assert.strictEqual(job.status, 'done');
    assert.strictEqual(job.energyMode, 'measured'); close(job.energyKWh, 0.15, 0.001);
    assert.strictEqual(job.filaments.length, 2);
    // Červená 14.21 g → RFID cievka (tiež po gramoch), biela 4.25 g → najbližší slot
    assert.strictEqual(job.filaments[0].spoolId, red.id);
    assert.strictEqual(store.get('spools', red.id).remaining, 785.8);
    assert.ok(job.cost.cost > 0 && job.timeMin >= 79);
    assert.ok(job.thumbnail);
    assert.ok(notes.some(n => n.startsWith('Hotovo: Test')), notes.join(' | '));
    assert.ok(!store.data.runtime.active[printer.id]);
    // Zrušená tlač: účtuje sa podľa priebehu
    await tracker.handleUpdate(printer, st('RUNNING', { subtaskName: 'Druhá', percent: 0, trayNow: '1' }));
    const act2 = store.data.runtime.active[printer.id];
    act2.slice = { timeS: 3600, weightG: 40, filaments: [{ id: 1, type: 'PETG', color: '#00FF00', usedG: 40 }] };
    await tracker.handleUpdate(printer, st('RUNNING', { subtaskName: 'Druhá', percent: 25, trayNow: '1' }));
    await tracker.handleUpdate(printer, st('IDLE', { subtaskName: 'Druhá', percent: 25 }));
    const job2 = store.data.jobs[1];
    assert.strictEqual(job2.status, 'cancelled');
    assert.strictEqual(job2.filaments[0].spoolId, green.id);
    close(job2.filaments[0].grams, 10, 0.01);
    close(store.get('spools', green.id).remaining, 490, 0.01);
    store.save(true);
  });

  await test('AMS: automatické priradenie RFID cievky, návrh pri viacerých, výmena cievky bez RFID', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P1S'), { name: 'P1S' }));
    const black = store.upsert('spools', { code: 'F-001', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Black', colorHex: '#000000', colorCode: '10101', netWeight: 1000, remaining: 1000, status: 'active' });
    const white1 = store.upsert('spools', { code: 'F-002', brand: 'Sunlu', material: 'PLA', colorHex: '#FFFFFF', status: 'active', remaining: 900 });
    const white2 = store.upsert('spools', { code: 'F-003', brand: 'eSun', material: 'PLA', colorHex: '#F8F8F8', status: 'active', remaining: 500 });
    const red = store.upsert('spools', { code: 'F-004', brand: 'Sunlu', material: 'PETG', colorHex: '#D00000', status: 'active', remaining: 700, ams: { printerId: printer.id, unit: '0', tray: '2' } });
    const notes = [];
    const tr = new JobTracker({ store, notify: (t, b) => notes.push(b), readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    const state = trays => ({ gcodeState: 'IDLE', ams: [{ id: '0', trays }], vt: null });
    const age = () => tr.slotSeen.forEach(v => { v.since -= 60000; });
    const trays = [
      { id: '0', empty: false, type: 'PLA', sub: 'PLA Basic', color: '#000000', remain: 50, uid: 'UID-BLACK-1', weight: 1000, profile: 'GFA00' },
      { id: '1', empty: false, type: 'PLA', sub: '', color: '#FFFFFF', remain: -1, uid: '' },
      { id: '2', empty: false, type: 'PETG', sub: '', color: '#D00000', remain: -1, uid: '' },
      { id: '3', empty: true }];
    tr.syncAms(printer, state(trays));
    assert.ok(!store.get('spools', black.id).ams, 'pred ustálením slotu sa nič nepriraďuje');
    assert.ok(store.get('spools', red.id).ams.sig, 'staršie priradenie prevezme stav slotu');
    age(); tr.syncAms(printer, state(trays));
    const b = store.get('spools', black.id);
    assert.strictEqual(b.rfid, 'UID-BLACK-1'); assert.strictEqual(b.ams.tray, '0'); assert.strictEqual(b.remaining, 500);
    const pend = store.get('printers', printer.id).amsPending || {};
    assert.deepStrictEqual((pend['0|1'] || {}).candidates.slice().sort(), [white1.id, white2.id].sort(), 'dve biele PLA – návrh na výber');
    assert.strictEqual(store.get('spools', red.id).ams.tray, '2');
    assert.ok(notes.some(n => /priradená F-001/.test(n)) && notes.some(n => /sedí 2 cievky/.test(n)), notes.join(' / '));
    // výmena cievky bez RFID: namiesto červenej PETG zelená PLA, v sklade jediná zelená
    const green = store.upsert('spools', { code: 'F-005', brand: 'Sunlu', material: 'PLA', colorHex: '#00AA00', status: 'active', remaining: 800 });
    trays[2] = { id: '2', empty: false, type: 'PLA', sub: '', color: '#00AA00', remain: -1, uid: '' };
    tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', red.id).ams.tray, '2', 'hneď po zmene sa ešte nič nemení');
    age(); tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', red.id).ams, null, 'stará cievka sa odpojí');
    assert.strictEqual(store.get('spools', green.id).ams.tray, '2', 'nová sa priradí');
    // vybratá RFID cievka a znova vložená
    trays[0] = { id: '0', empty: true };
    tr.syncAms(printer, state(trays)); age(); tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', black.id).ams, null);
    trays[0] = { id: '0', empty: false, type: 'PLA', sub: 'PLA Basic', color: '#000000', remain: 40, uid: 'UID-BLACK-1', weight: 1000, profile: 'GFA00' };
    tr.syncAms(printer, state(trays));
    assert.strictEqual(store.get('spools', black.id).ams.tray, '0', 'RFID cievka sa priradí hneď');
  });

  await test('spotreba po vrstvách: doteraz počas tlače a pri zrušenej tlači', async () => {
    const r = await parsers.parse3mf(buf3mf, { layers: true });
    const prof = r.plates[0].layers;
    assert.strictEqual(prof.n, 5);
    assert.deepStrictEqual(prof.f['1'], [0.063, 0.375, 0.688, 1, 1, 1]);
    assert.deepStrictEqual(prof.f['3'], [0, 0, 0, 0.2, 0.6, 1]);
    const pr = calc.sliceProgress({ filaments: [{ id: 1, usedG: 14.21 }, { id: 3, usedG: 4.25 }] }, { percent: 60, layer: 4 }, prof);
    assert.strictEqual(pr.method, 'layers');
    assert.deepStrictEqual(pr.filaments.map(f => f.grams), [14.2, 1.7]);
    assert.deepStrictEqual(calc.sliceProgress({ filaments: [{ id: 1, usedG: 10 }] }, { percent: 25, layer: 4 }, null).filaments[0].grams, 2.5, 'bez súboru podľa percent');
    // zrušená tlač vo vrstve 4: biela (filament 3) len rozrobená, červená celá
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    store.data.settings.autoDeduct = false;
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P1S'), { name: 'P1S', connection: 'lan', ip: '1.2.3.4', serial: SERIAL, accessCode: 'x' }));
    const tr = new JobTracker({ store, readPlug: async () => null, fetchPrintFile: async () => ({ ok: true, buffer: buf3mf }), parse3mf: (b, o) => parsers.parse3mf(b, o) });
    const st = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, layer: 0, subtaskName: 'Vrstvy', startTime: null, gcodeFile: '/data/Metadata/plate_1.gcode', trayNow: '0', ams: [], vt: null }, extra || {});
    await tr.handleUpdate(printer, st('IDLE'));
    await tr.handleUpdate(printer, st('PREPARE'));
    const act = store.data.runtime.active[printer.id];
    await tr.loadSlice(printer, act);
    assert.ok(act.slice.layers && act.slice.layers.n === 5, 'profil vrstiev sa uloží k tlači');
    await tr.handleUpdate(printer, st('RUNNING', { percent: 60, layer: 4 }));
    await tr.handleUpdate(printer, st('IDLE', { percent: 60, layer: 4 }));
    const job = store.data.jobs.find(j => j.name === 'Vrstvy');
    assert.strictEqual(job.status, 'cancelled');
    assert.deepStrictEqual(job.filaments.map(f => f.grams), [14.2, 1.7]);
  });

  await test('presun spotreby zo zle priradenej cievky', () => {
    const d = {
      settings: JSON.parse(JSON.stringify(models.DEFAULT_SETTINGS)),
      printers: [Object.assign(models.defaultPrinter('P1S'), { id: 'p' })],
      spools: [{ id: 'a', material: 'PLA', remaining: 500, price: 20, netWeight: 1000 }, { id: 'b', material: 'PLA', remaining: 800, price: 30, netWeight: 1000 }, { id: 'c', material: 'PLA', rfid: 'X', remaining: 300, price: 25, netWeight: 1000 }],
      jobs: [
        { id: 'j1', printerId: 'p', status: 'done', timeMin: 60, quantity: 1, runs: 1, filaments: [{ spoolId: 'a', grams: 40 }], deducted: [{ spoolId: 'a', grams: 40 }] },
        { id: 'j2', printerId: 'p', status: 'done', timeMin: 30, quantity: 1, runs: 1, filaments: [{ spoolId: 'a', grams: 10 }], deducted: [{ spoolId: 'a', grams: 10 }] }]
    };
    assert.deepStrictEqual(calc.moveSpoolUsage(d, 'a', 'b', ['j1']), { grams: 40, jobs: 1 });
    assert.deepStrictEqual(d.spools.map(s => s.remaining), [540, 760, 300]);
    assert.strictEqual(d.jobs[0].filaments[0].spoolId, 'b');
    assert.deepStrictEqual(d.jobs[0].deducted, [{ spoolId: 'b', grams: 40 }]);
    assert.ok(Math.abs(d.jobs[0].cost.material - 1.2) < 0.01, 'náklady podľa novej cievky');
    assert.strictEqual(d.jobs[1].filaments[0].spoolId, 'a', 'neoznačený záznam ostane');
    calc.moveSpoolUsage(d, 'a', 'c', ['j2']);
    assert.deepStrictEqual(d.spools.map(s => s.remaining), [550, 760, 290], 'aj originálnej cievke sa odpočítajú gramy');
    assert.deepStrictEqual(d.jobs[1].deducted, [{ spoolId: 'c', grams: 10 }]);
    calc.moveSpoolUsage(d, 'c', null, ['j2']);
    assert.strictEqual(d.spools[2].remaining, 300);
    assert.strictEqual(d.jobs[1].filaments[0].spoolId, null); assert.strictEqual(d.jobs[1].needsReview, true);
    // zostatok správnej cievky už medzitým opravilo AMS: tie isté gramy sa neodpočítajú druhý raz
    Object.assign(d.spools[2], { remaining: 290, amsAt: '2026-12-02T10:00:00Z' });
    d.jobs.push({ id: 'j3', printerId: 'p', status: 'done', date: '2026-12-01T10:00:00Z', startAt: '2026-12-01T10:00:00Z', timeMin: 30, quantity: 1, runs: 1, filaments: [{ spoolId: 'a', grams: 10 }], deducted: [{ spoolId: 'a', grams: 10 }] });
    calc.moveSpoolUsage(d, 'a', 'c', ['j3']);
    assert.deepStrictEqual(d.spools.map(s => s.remaining), [560, 760, 290]);
    calc.moveSpoolUsage(d, 'c', null, ['j3']);
    assert.strictEqual(d.spools[2].remaining, 290, 'a ani sa nevrátia');
  });

  await test('zostatok originálnej cievky: gramy z tlačí, percentá AMS len ako kontrola nad 10 g', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'))); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P2S'), { name: 'P2S', connection: 'lan', ip: '1.2.3.4', serial: 'P2', accessCode: 'x' }));
    const UID = 'ABCD0000000000000000000000000036';
    const sp = store.upsert('spools', { code: 'F-036', brand: 'Bambu Lab', material: 'PLA', subtype: 'Matte', colorHex: '#1B1B1D', netWeight: 1000, remaining: 1000, price: 20, rfid: UID, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '0' } });
    const logs = [];
    const tr = new JobTracker({ store, notify: () => {}, log: (p, t) => logs.push(t), readPlug: async () => null, fetchPrintFile: async () => ({ ok: false }), parse3mf: () => null });
    let pct = 100;
    const st = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, subtaskName: 'Stojan', startTime: null, gcodeFile: '', trayNow: '0', remainTracking: true,
      ams: [{ id: '0', trays: [{ id: '0', empty: false, type: 'PLA', color: '#1B1B1D', remain: pct, uid: UID, weight: 1000 }] }], vt: null }, extra || {});
    const left = () => store.get('spools', sp.id).remaining;
    const send = async (gs, extra) => { const s = st(gs, extra); tr.syncAms(printer, s); await tr.handleUpdate(printer, s); };
    const print = async (name, g, during, after) => {
      await send('RUNNING', { subtaskName: name });
      const act = store.data.runtime.active[printer.id];
      act.slice = { v: 2, source: 'cloud', timeS: 3600, weightG: g, filaments: [{ id: 1, of: 1, type: 'PLA', color: '#1B1B1D', usedG: g, unit: '0', tray: '0' }] };
      act.sliceTried = true; act.lastTick = Date.now() - 60000;
      if (during !== undefined) pct = during;
      await send('RUNNING', { subtaskName: name, percent: 60 });
      await send('FINISH', { subtaskName: name, percent: 100 });
      if (after !== undefined) pct = after;
      await send('FINISH', { subtaskName: name, percent: 100 });
      await send('IDLE', { subtaskName: name });
    };
    await send('IDLE');
    assert.strictEqual(left(), 1000);
    // AMS počas tlače klesne na 98 %, z tlače je 14,2 g – platia gramy
    await print('A', 14.2, 98);
    assert.strictEqual(left(), 985.8);
    assert.deepStrictEqual(store.data.jobs[store.data.jobs.length - 1].deducted, [{ spoolId: sp.id, grams: 14.2 }]);
    // údaj z AMS mešká a zmení sa až po tlači: nič sa neprepíše ani neodpočíta dvakrát
    await print('B', 120, undefined, 86);
    assert.strictEqual(left(), 865.8);
    // tlačilo sa bez Filamentára: AMS klesne o 20 %, zostatok sa opraví podľa neho
    pct = 66; await send('IDLE');
    assert.strictEqual(left(), 660);
    assert.ok(logs.some(t => /opravený podľa AMS, 866 g → 660 g/.test(t)), logs.join('\n'));
    // odvážená hodnota sa neprepíše, ďalej sa sleduje pokles od nej
    store.upsert('spools', { id: sp.id, remaining: 700, lastWeighed: new Date().toISOString() }); models.amsRebase(store.get('spools', sp.id));
    await send('IDLE'); assert.strictEqual(left(), 700);
    await print('C', 30, 63);
    assert.strictEqual(left(), 670);
    pct = 53; await send('IDLE');
    assert.strictEqual(left(), 570, 'o 10 % menej bez tlače = o 100 g menej, od odváženej hodnoty');
    // AMS percentá nemení: gramy z tlačí platia ďalej, aj keď sa údaj doplní neskôr
    await print('D', 50);
    await send('IDLE'); assert.strictEqual(left(), 520);
    pct = 48; await send('IDLE'); assert.strictEqual(left(), 520);
    // koniec tlače čaká na zásuvku a medzitým príde nový údaj z AMS: spotreba sa odpočíta len raz
    let release; tr.readPlug = () => new Promise(r => { release = r; });
    printer.plug = { type: 'shelly', ip: '192.168.1.9' };
    tr.syncAms(printer, st('RUNNING', { subtaskName: 'E' }));
    const starting = tr.handleUpdate(printer, st('RUNNING', { subtaskName: 'E' }));
    while (!release) await new Promise(r => setTimeout(r, 1));
    release({ totalKWh: 1 }); await starting; release = null;
    const act = store.data.runtime.active[printer.id];
    Object.assign(act, { slice: { v: 2, source: 'cloud', timeS: 3600, weightG: 40, filaments: [{ id: 1, of: 1, type: 'PLA', color: '#1B1B1D', usedG: 40, unit: '0', tray: '0' }] }, sliceTried: true, lastTick: Date.now() - 60000 });
    await tr.handleUpdate(printer, st('RUNNING', { subtaskName: 'E', percent: 90 }));
    const ending = tr.handleUpdate(printer, st('FINISH', { subtaskName: 'E', percent: 100 }));
    while (!release) await new Promise(r => setTimeout(r, 1));
    pct = 44; tr.syncAms(printer, st('FINISH', { subtaskName: 'E', percent: 100 }));
    release({ totalKWh: 1.2 }); await ending;
    printer.plug = null;
    await send('IDLE');
    assert.strictEqual(left(), 480);
    // bez automatického odpočtu vedie zostatok AMS ako doteraz
    store.data.settings.autoDeduct = false;
    pct = 43; await send('IDLE'); assert.strictEqual(left(), 470);
    // cievka, o ktorej Filamentár nič nevie, preberie prvý údaj z AMS; tá s vlastným odpočtom nie
    store.data.settings.autoDeduct = true;
    const { applyAmsRemain } = require('../src/main/tracker');
    const fresh = { rfid: 'N', netWeight: 1000, remaining: 1000 }; applyAmsRemain(fresh, 62, 10); assert.strictEqual(fresh.remaining, 620);
    const own = { rfid: 'O', netWeight: 1000, remaining: 620, ownRemaining: true }; applyAmsRemain(own, 100, 10); assert.strictEqual(own.remaining, 620);
    const off = { rfid: 'P', netWeight: 1000, remaining: 620, syncRemain: false }; applyAmsRemain(off, 30, 10); assert.strictEqual(off.remaining, 620);
    // kilová aj štvrťkilová cievka: krok AMS je 1 % hmotnosti, hranica najmenej 10 g
    const small = { rfid: 'S', netWeight: 250, remaining: 250 }; applyAmsRemain(small, 100, 10); small.remaining = 242; applyAmsRemain(small, 95, 10); assert.strictEqual(small.remaining, 242);
    applyAmsRemain(small, 80, 10); assert.strictEqual(small.remaining, 200);
  });

  await test('odpracované hodiny tlačiarne: cloud, história, ručne a bežiaca tlač', () => {
    const p = { id: 'p1', lifetimeHours: 1000, hoursOffset: 10 };
    const jobs = [{ printerId: 'p1', status: 'done', cost: { hours: 2.5 } }, { printerId: 'p1', status: 'quote', cost: { hours: 99 } }, { printerId: 'p2', status: 'done', cost: { hours: 7 } }, { printerId: 'p1', status: 'done', timeMin: 30 }];
    let h = calc.printerHours(p, jobs, 0);
    assert.strictEqual(h.source, 'history'); assert.strictEqual(h.history, 3); assert.strictEqual(h.total, 13); assert.strictEqual(h.jobs, 2);
    h = calc.printerHours(Object.assign({}, p, { hoursStats: { cloudHours: 880, cloudCount: 400, fetchedAt: new Date().toISOString() } }), jobs, 90);
    assert.strictEqual(h.source, 'cloud'); assert.strictEqual(h.total, 880 + 10 + 1.5, 'história sa s cloudom nesčíta dvakrát');
    assert.ok(h.pct > 0.89 && h.remaining > 108 && h.remaining < 109);
  });

  mqttServer.close(); broker.close();
  console.log(results.join('\n'));
  console.log(`\n${passed}/${results.length} testov prešlo`);
  setTimeout(() => process.exit(process.exitCode || 0), 300);
})();
