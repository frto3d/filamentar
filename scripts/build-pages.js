// Offline sklad pre GitHub Pages: node scripts/build-pages.js [výstupný priečinok]
const path = require('path');
const { buildPagesSite } = require('../src/main/offline-build');
const out = path.resolve(process.argv[2] || 'dist-pages');
buildPagesSite(out, require('../package.json').version);
console.log('Offline sklad zostavený do ' + out);
