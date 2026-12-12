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

console.log(`${ok}/6 testov prešlo`);
