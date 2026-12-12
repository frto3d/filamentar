// Knižnica filamentov: integrita údajov, hľadanie podľa kódu, AMS a vlastné rady.
const assert = require('assert');
const M = require('../src/shared/models.js');
const L = require('../src/shared/library.js');
const DATA = require('../src/shared/library-data.js');

let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  ok  ' + name); };

t('údaje: materiály, farby a kódy sú platné', () => {
  const mats = Object.keys(M.MATERIALS);
  assert.ok(DATA.brands.length >= 30);
  DATA.brands.forEach(b => b.lines.forEach(l => {
    assert.ok(mats.includes(l.m), `${b.n}: neznámy materiál ${l.m}`);
    l.c.forEach(c => [].concat(c[1]).forEach(h => assert.ok(/^[0-9A-F]{6}$/.test(h), `${b.n} ${c[0]}: zlý hex ${h}`)));
  }));
  const bambu = DATA.brands[0];
  assert.strictEqual(bambu.n, 'Bambu Lab');
  const codes = bambu.lines.flatMap(l => l.c.map(c => c[2]));
  assert.ok(codes.length > 300 && codes.every(c => /^\d{5}$/.test(c)), 'Bambu Lab má mať 5-miestne kódy farieb');
  assert.strictEqual(new Set(codes).size, codes.length, 'kódy farieb Bambu Lab sú jedinečné');
});

t('oficiálne rady a farby Bambu Lab', () => {
  const basic = L.findLine('Bambu Lab', 'PLA', 'Basic', []);
  assert.ok(basic && basic.id === 'GFA00' && basic.official);
  const jade = L.findColor(basic, '10100');
  assert.deepStrictEqual([jade.name, jade.hex], ['Jade White', '#FFFFFF']);
  assert.strictEqual(L.findColor(basic, 'jade white').code, '10100');
  assert.ok(L.findLine('Bambu Lab', 'PETG', 'HF', []));
  assert.ok(L.findLine('Bambu Lab', 'TPU', '75A', [], 2.85), 'TPU 75A má priemer 2,85 mm');
  assert.ok(basic.colors.some(c => c.hexes && c.hexes.length > 1), 'prechodové farby majú viac odtieňov');
});

t('hľadanie podľa kódu a názvu', () => {
  const r = L.search('10101', []);
  assert.strictEqual(r[0].color.name, 'Black');
  assert.strictEqual(r[0].line.subtype, 'Basic');
  assert.ok(L.search('matte charcoal', []).some(x => x.color.code === '11101'));
  assert.ok(L.search('prusament galaxy', []).length > 0);
});

t('cievka z AMS dostane oficiálny rad a názov farby', () => {
  const m = L.matchTray({ type: 'PLA', sub: 'PLA Basic', profile: 'GFA00', color: 'FFFFFFFF' }, []);
  assert.strictEqual(m.line.subtype, 'Basic');
  assert.strictEqual(m.color.name, 'Jade White');
  const m2 = L.matchTray({ type: 'PLA', sub: 'PLA Matte', profile: '', color: '#000000' }, []);
  assert.strictEqual(m2.color.code, '11101');
  assert.strictEqual(L.matchTray({ type: 'PLA', sub: '', profile: '', color: '#000000' }, []), null);
  assert.strictEqual(L.matchTray({ type: 'PETG', sub: 'HF', profile: '', color: '#000000' }, []).line.name, 'PETG HF');
});

t('vlastné rady a farby sa pridajú do knižnice', () => {
  const custom = [
    { id: 'l1', brand: 'Filament PM', material: 'PETG', subtype: '', colors: [{ name: 'Černá', hex: '#111111', code: 'PM-01' }] },
    { id: 'l2', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colors: [{ name: 'Moja zelená', hex: '#00ff00', code: '' }, { name: 'Black', hex: '#000000' }] }
  ];
  const pm = L.linesFor('Filament PM', custom);
  assert.strictEqual(pm.length, 1);
  assert.strictEqual(pm[0].colors[0].code, 'PM-01');
  const basic = L.findLine('Bambu Lab', 'PLA', 'Basic', custom);
  assert.ok(basic.colors.some(c => c.name === 'Moja zelená' && c.own), 'vlastná farba doplní oficiálny rad');
  assert.strictEqual(basic.colors.filter(c => c.name === 'Black').length, 1, 'farba sa nezdvojí');
  const brands = L.brands(custom, [{ brand: 'Môj výrobca' }]);
  assert.strictEqual(brands[0].name, 'Bambu Lab');
  assert.ok(brands.find(b => b.name === 'Môj výrobca').own);
  assert.ok(L.search('PM-01', custom).length === 1);
});

t('názov cievky bez opakovania materiálu', () => {
  assert.strictEqual(M.spoolTitle({ brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Jade White' }), 'Bambu Lab PLA Basic Jade White');
  assert.strictEqual(M.spoolTitle({ brand: 'eSun', material: 'PLA', subtype: 'PLA+', colorName: 'Black' }), 'eSun PLA+ Black');
  assert.strictEqual(M.spoolTitle({ brand: 'Bambu Lab', material: 'PA-CF', subtype: 'PA6-CF', colorName: 'Black' }), 'Bambu Lab PA6-CF Black');
  assert.strictEqual(M.productName('Iný', 'HIPS'), 'HIPS');
});

console.log(`${ok}/6 testov prešlo`);
