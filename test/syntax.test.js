// Každý skript aplikácie sa musí dať načítať – preklep v okne by sa inak ukázal až po spustení.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
  }
})(path.join(__dirname, '../src'));
for (const f of files) {
  const code = fs.readFileSync(f, 'utf8').replace(/^#!.*/, '');
  try { new vm.Script(/src[\\/]main[\\/]/.test(f) ? `(function (require, module, exports, __dirname, __filename) {${code}\n})` : code, { filename: f }); }
  catch (e) { console.error(e.stack.split('\n').slice(0, 5).join('\n')); process.exit(1); }
}
console.log(`syntax ok (${files.length} súborov)`);
