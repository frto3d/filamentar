// Offline sklad: export skladu, zmeny z mobilu a zlúčenie so spotrebou tlačiarne.
const assert = require('assert');
const MS = require('../src/shared/mobilesync.js');

let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  ok  ' + name); };
const clone = o => JSON.parse(JSON.stringify(o));
const iso = minAgo => new Date(Date.now() - minAgo * 60000).toISOString();

function pcData() {
  return {
    settings: { currency: 'EUR', lowStockDefault: 200 }, meta: { spoolCounter: 3 }, printers: [{ id: 'p1', accessCode: 'TAJNE' }],
    spools: [
      { id: 's1', code: 'F-001', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Black', colorCode: '10101', netWeight: 1000, remaining: 800, price: 19.99, status: 'active' },
      { id: 's2', code: 'F-002', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Jade White', netWeight: 1000, remaining: 500, price: 19.99, status: 'active' },
      { id: 's3', code: 'F-003', brand: 'eSun', material: 'PETG', subtype: '', colorName: 'Black', netWeight: 1000, remaining: 300, status: 'active' }
    ],
    jobs: [], library: []
  };
}

let pc, snap, mob, changes;
t('sklad pre mobil bez tlačiarní a kľúčov', () => {
  pc = pcData();
  snap = JSON.parse(JSON.stringify(MS.snapshotForMobile(pc, '1.8.0')));
  assert.strictEqual(snap.kind, 'filamentar-sklad');
  assert.strictEqual(snap.spools.length, 3);
  assert.ok(!JSON.stringify(snap).includes('TAJNE') && !('printers' in snap));
  assert.deepStrictEqual(MS.normalizeSnapshot(snap), snap);
  assert.strictEqual(MS.normalizeSnapshot(Object.assign(pcData(), { jobs: [] })).spools.length, 3, 'celá záloha sa dá použiť tiež');
  assert.throws(() => MS.normalizeSnapshot({ kind: 'filamentar-zmeny' }), /zmeny z offline skladu/);
});

t('mobil: zmeny oproti základu bez falošných rozdielov', () => {
  mob = { spools: clone(snap.spools), library: [] };
  // formulár v mobile vracia prázdne hodnoty a čísla inak – nesmie to byť zmena
  Object.assign(mob.spools[2], { subtype: '', price: '', noRebuy: false, colors: null, lowThreshold: 200, diameter: 1.75, colorHex: undefined });
  Object.assign(mob.spools[1], { colorHex: '#ffffff' }); snap.spools[1].colorHex = '#FFFFFF';
  assert.strictEqual(MS.diffMobile(snap, mob, 'm1').count, 0);
  // odváženie F-001 pred 30 min na 650 g, cena F-002, F-003 odobratá, nová cievka
  Object.assign(mob.spools[0], { remaining: 650, _rAt: iso(30) });
  mob.spools[1].price = 21.5;
  mob.spools.splice(2, 1);
  mob.spools.push({ id: 'm-abc', brand: 'Bambu Lab', material: 'PETG', subtype: 'HF', colorName: 'Cyan', colorCode: '30603', netWeight: 1000, remaining: 1000, status: 'active', _rAt: iso(20) });
  mob.library.push({ id: 'm-l1', brand: 'Filament PM', material: 'PLA', subtype: '', colors: [{ name: 'Černá', hex: '#111111', code: 'PM1' }] });
  changes = JSON.parse(JSON.stringify(MS.diffMobile(snap, mob, 'm1')));
  assert.strictEqual(changes.added.length, 1);
  assert.deepStrictEqual(changes.changed.map(c => c.id).sort(), ['s1', 's2']);
  assert.strictEqual(changes.changed.find(c => c.id === 's1').fields, undefined, 'váženie nie je zmena polí');
  assert.deepStrictEqual(changes.changed.find(c => c.id === 's2').fields, { price: 21.5 });
  assert.deepStrictEqual(changes.deleted.map(d => d.id), ['s3']);
  assert.strictEqual(changes.count, 5);
});

t('počítač: spotreba tlačiarne po vážení sa odpočíta', () => {
  // medzitým: tlač pred 60 min (pred vážením) 40 g a tlač pred 10 min (po vážení) 25 g z F-001
  pc.spools[0].remaining = 800 - 40 - 25;
  pc.jobs.push({ id: 'j1', deducted: [{ spoolId: 's1', grams: 40 }], deductedAt: iso(60) });
  pc.jobs.push({ id: 'j2', deducted: [{ spoolId: 's1', grams: 25 }], deductedAt: iso(10) });
  const plan = MS.planChanges(pc, changes);
  const rem = plan.items.find(i => i.kind === 'remaining');
  assert.strictEqual(rem.to, 625, '650 g odvážených − 25 g z tlače po vážení');
  assert.strictEqual(rem.used, 25);
  assert.deepStrictEqual(Object.keys(plan.counts).sort(), ['add', 'delete', 'edit', 'library', 'remaining']);
  let n = 3;
  const res = MS.applyChanges(pc, changes, { newSpool: f => { const s = Object.assign({ id: 'new' + (++n), code: 'F-00' + n }, f); pc.spools.push(s); return s; }, newId: () => 'lib1' });
  assert.strictEqual(res.applied, 5);
  assert.strictEqual(pc.spools.find(s => s.id === 's1').remaining, 625);
  assert.strictEqual(pc.spools.find(s => s.id === 's2').price, 21.5);
  assert.ok(!pc.spools.some(s => s.id === 's3'), 'odobratá cievka je preč');
  const added = pc.spools.find(s => s.colorCode === '30603');
  assert.ok(added && added.code === 'F-004' && added.remaining === 1000 && added.subtype === 'HF');
  assert.strictEqual(pc.library[0].colors[0].code, 'PM1');
  assert.deepStrictEqual(pc.meta.mobileImports, [changes.id]);
});

t('ten istý súbor druhýkrát nič nezdvojí', () => {
  pc.spools.find(s => s.id === 's1').remaining = 600; // ďalšia tlač po zlúčení
  const plan = MS.planChanges(pc, changes);
  assert.ok(plan.already);
  assert.strictEqual(plan.active, 1, 'len cena sa porovná znova, ostatné je preskočené');
  const before = pc.spools.length;
  MS.applyChanges(pc, changes, { newSpool: () => { throw new Error('nemá pridávať'); } });
  assert.strictEqual(pc.spools.length, before);
  assert.strictEqual(pc.spools.find(s => s.id === 's1').remaining, 600, 'staršie váženie neprepíše novší stav');
  assert.strictEqual(pc.library[0].colors.length, 1);
});

t('nový sklad pre mobil vie, ktoré zmeny sú už v počítači', () => {
  const snap2 = MS.snapshotForMobile(pc, '1.8.0');
  assert.ok(snap2.appliedChanges.includes(changes.id));
  assert.ok(snap2.spools.some(s => s.code === 'F-004'));
});

t('zlý súbor sa odmietne', () => {
  assert.throws(() => MS.planChanges(pcData(), { kind: 'filamentar-sklad' }), /nie sú zmeny/);
});

// ---------- Sklad doplnkov ----------
function supData() {
  return {
    settings: { currency: 'EUR', supplyCategories: ['Magnety', 'Lepidlá', 'Iné'] }, meta: {}, printers: [], spools: [], jobs: [], library: [],
    supplies: [
      { id: 'd1', name: 'Magnet', variant: '6 × 3 mm', category: 'Magnety', unit: 'ks', remaining: 64, unitPrice: 0.089, minQty: 20, purchases: [{ id: 'b1', date: iso(9000), qty: 100, total: 8.9 }] },
      { id: 'd2', name: 'Lepidlo', variant: '', category: 'Lepidlá', unit: 'g', remaining: 12.5, unitPrice: 0.3, purchases: [] },
      { id: 'd3', name: 'Starý LED', variant: '', category: 'Iné', unit: 'm', remaining: 2, unitPrice: 1, purchases: [] }
    ]
  };
}
const hooks = () => { let n = 0; return { newSpool: () => { throw new Error('nemá pridávať cievku'); }, newId: p => p + 'new' + (++n) }; };
const offState = s => ({ spools: clone(s.spools), library: clone(s.library), supplies: clone(s.supplies), supplyCategories: null });

t('doplnky: nákup z offline súboru sa pripočíta k tomu, čo medzitým odpočítali tlače', () => {
  const d = supData(), s0 = clone(MS.snapshotForOffline(d, '1'));
  assert.strictEqual(s0.supplies[0].purchases.length, 1, 'nákupy sú v offline súbore');
  const st = offState(s0);
  assert.strictEqual(MS.diffMobile(s0, st, 'x').count, 0, 'bez zmeny nič na export');
  const m = st.supplies[0];
  m.purchases = [{ id: 'n1', at: iso(30), date: iso(30), qty: 50, total: 5 }].concat(m.purchases); m.remaining = 114; m.unitPrice = 0.1; m.priceFromBuy = true; m.priceAt = iso(30);
  // vo Filamentári medzitým: tlač odpočítala 10 ks a pribudol iný nákup 5 ks
  d.supplies[0].remaining = 64 - 10 + 5; d.supplies[0].purchases.unshift({ id: 'pc1', at: iso(40), qty: 5, total: 0 });
  d.jobs.push({ id: 'j', deductedSupplies: [{ supplyId: 'd1', qty: 10 }], deductedAt: iso(20) });
  const ch = clone(MS.diffMobile(s0, st, 'x'));
  assert.strictEqual(ch.count, 1);
  const plan = MS.planChanges(d, ch);
  assert.deepStrictEqual(plan.items.map(i => i.kind), ['edit', 'purchase']);
  assert.ok(/50 ks za 5,00 €, na sklade 59 ks → 109 ks/.test(plan.items[1].detail), plan.items[1].detail);
  assert.strictEqual(MS.applyChanges(d, ch, hooks()).applied, 1);
  assert.strictEqual(d.supplies[0].remaining, 109);
  assert.deepStrictEqual(d.supplies[0].purchases.map(b => b.id), ['n1', 'pc1', 'b1']);
  assert.strictEqual(d.supplies[0].unitPrice, 0.1);
  // ten istý súbor znova: nič
  const again = MS.planChanges(d, ch);
  assert.strictEqual(again.active, 0, JSON.stringify(again.items));
  MS.applyChanges(d, ch, hooks());
  assert.strictEqual(d.supplies[0].remaining, 109);
  // nová cena vo Filamentári sa starším súborom neprepíše
  d.supplies[0].unitPrice = 0.2; d.supplies[0].priceAt = iso(1);
  MS.applyChanges(d, ch, hooks());
  assert.strictEqual(d.supplies[0].unitPrice, 0.2);
});

t('doplnky: spočítaný stav platí v čase opravy, potom tlače aj nákupy', () => {
  const d = supData(), s0 = clone(MS.snapshotForOffline(d, '1')), st = offState(s0), m = st.supplies[0];
  // nákup 10 ks, potom spočítané 40 ks, potom ďalší nákup 20 ks
  m.purchases = [{ id: 'n2', at: iso(10), qty: 20, total: 2 }, { id: 'n1', at: iso(50), qty: 10, total: 1 }].concat(m.purchases);
  m.remainingAt = iso(30); m.remaining = 60;
  d.jobs.push({ id: 'pred', deductedSupplies: [{ supplyId: 'd1', qty: 7 }], deductedAt: iso(60) }, { id: 'po', deductedSupplies: [{ supplyId: 'd1', qty: 4 }], deductedAt: iso(20) });
  d.supplies[0].remaining = 64 - 11;
  const ch = clone(MS.diffMobile(s0, st, 'x'));
  assert.deepStrictEqual(ch.supplies.changed[0].stock.remaining, 40);
  const rem = MS.planChanges(d, ch).items.find(i => i.kind === 'remaining');
  assert.strictEqual(rem.to, 56, '40 spočítaných − 4 z tlače potom + 20 z nákupu potom');
  assert.ok(/spočítané 40 ks, mínus 4 ks z tlačí potom, plus 20 ks z nákupov potom/.test(rem.detail), rem.detail);
  MS.applyChanges(d, ch, hooks());
  assert.strictEqual(d.supplies[0].remaining, 56);
  // ďalší export toho istého offline súboru s jedným novým nákupom: pripočíta sa len ten
  m.purchases.unshift({ id: 'n3', at: iso(5), qty: 3, total: 1 }); m.remaining = 63;
  const ch2 = clone(MS.diffMobile(s0, st, 'x'));
  MS.applyChanges(d, ch2, hooks());
  assert.strictEqual(d.supplies[0].remaining, 59);
  assert.strictEqual(d.supplies[0].purchases.length, 4);
  // stav opravený vo Filamentári neskôr ako v offline súbore ostane
  d.supplies[0].remaining = 30; d.supplies[0].remainingAt = iso(1);
  assert.strictEqual(MS.planChanges(d, ch2).active, 0);
  MS.applyChanges(d, ch2, hooks());
  assert.strictEqual(d.supplies[0].remaining, 30);
});

t('doplnky: nový, upravený, zmazaný a kategórie; opakovaný import nič nezdvojí', () => {
  const d = supData(), s0 = clone(MS.snapshotForOffline(d, '1')), st = offState(s0);
  st.supplies.push({ id: 'o-1', name: 'Skrutka', variant: 'M3', category: 'Spojovací materiál', unit: 'ks', remaining: 200, unitPrice: 0.02, minQty: 0, shop: '', note: '', created: iso(15), editedAt: iso(15), priceAt: iso(15), purchases: [{ id: 'k1', at: iso(15), qty: 200, total: 4 }] });
  Object.assign(st.supplies[1], { minQty: 5, note: 'v zásuvke', editedAt: iso(12) });
  st.supplies.splice(2, 1);
  st.supplyCategories = ['Magnety', 'Lepidlá', 'Spojovací materiál', 'Iné'];
  const ch = clone(MS.diffMobile(s0, st, 'x'));
  assert.strictEqual(ch.count, 4);
  const plan = MS.planChanges(d, ch);
  assert.deepStrictEqual(plan.items.map(i => i.kind).sort(), ['add', 'category', 'delete', 'edit']);
  assert.ok(plan.items.every(i => i.group === 'supplies'));
  MS.applyChanges(d, ch, hooks());
  const sk = d.supplies.find(x => x.name === 'Skrutka');
  assert.ok(sk && sk.id === 'dnew1' && sk.remaining === 200 && sk.purchases.length === 1);
  assert.strictEqual(d.supplies.find(x => x.id === 'd2').minQty, 5);
  assert.ok(!d.supplies.some(x => x.id === 'd3'));
  assert.deepStrictEqual(d.settings.supplyCategories, ['Magnety', 'Lepidlá', 'Iné', 'Spojovací materiál']);
  // tlač minula 30 ks, v offline súbore k novému doplnku pribudol nákup a zmenil sa názov
  sk.remaining = 170;
  const o = st.supplies.find(x => x.id === 'o-1');
  o.purchases.unshift({ id: 'k2', at: iso(3), qty: 100, total: 2 }); o.remaining = 300; o.name = 'Skrutka s valcovou hlavou'; o.editedAt = iso(3);
  const ch2 = clone(MS.diffMobile(s0, st, 'x'));
  assert.deepStrictEqual(MS.planChanges(d, ch2).items.filter(i => i.kind !== 'skip').map(i => i.kind), ['edit', 'purchase']);
  MS.applyChanges(d, ch2, hooks());
  assert.strictEqual(d.supplies.filter(x => /Skrutka/.test(x.name)).length, 1);
  assert.strictEqual(sk.remaining, 270);
  assert.strictEqual(sk.name, 'Skrutka s valcovou hlavou');
  // doplnok zmazaný vo Filamentári sa starším súborom nevráti
  d.supplies = d.supplies.filter(x => x !== sk);
  MS.applyChanges(d, ch2, hooks());
  assert.ok(!d.supplies.some(x => /Skrutka/.test(x.name)));
});

t('zmeny zo staršieho offline súboru (bez doplnkov) doplnky nemenia', () => {
  const d = supData(), before = JSON.stringify(d.supplies);
  MS.applyChanges(d, changes, { newSpool: f => { const s = Object.assign({ id: 'nx', code: 'F-9' }, f); d.spools.push(s); return s; } });
  assert.strictEqual(JSON.stringify(d.supplies), before);
});

console.log(`${ok}/10 testov prešlo`);
