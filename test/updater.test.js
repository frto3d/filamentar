// Aktualizácie v nainštalovanej aplikácii: electron-builder vyhodí z package.json časť „build“,
// adresa repozitára preto musí byť známa aj bez nej.
const assert = require('assert');
const path = require('path');
const Module = require('module');
const stub = require('./electron-stub');
const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
  if (req === 'electron') return stub;
  if (req.endsWith('package.json') && parent && /updater\.js$/.test(parent.filename)) return { name: 'filamentar', version: '1.5.1' }; // ako v app.asar
  return origLoad.apply(this, arguments);
};
const { setupUpdater, publishConfig } = require('../src/main/updater.js');

(async () => {
  const pub = publishConfig();
  assert.deepStrictEqual([pub.owner, pub.repo], ['frto3d', 'filamentar']);

  const feeds = [], sent = [];
  const handlers = {};
  const fake = {
    setFeedURL: o => feeds.push(o),
    on: (ev, fn) => { handlers[ev] = fn; },
    checkForUpdates: async () => { handlers['checking-for-update'](); handlers['update-available']({ version: '9.9.9' }); }
  };
  const up = setupUpdater({ send: (...a) => sent.push(a), notify: () => {}, autoUpdater: fake, isPackaged: true });
  assert.notStrictEqual(up.state().state, 'off', 'nainštalovaná aplikácia musí mať aktualizácie zapnuté');
  assert.strictEqual(up.state().releasesUrl, 'https://github.com/frto3d/filamentar/releases/latest');
  assert.deepStrictEqual(feeds, [{ provider: 'github', owner: 'frto3d', repo: 'filamentar' }]);
  assert.ok(fake.allowDowngrade === false && fake.allowPrerelease === false && fake.disableWebInstaller === true, 'staršia verzia sa nesmie nainštalovať');
  await up.check();
  assert.ok(['downloading', 'available'].includes(up.state().state) && up.state().version === '9.9.9');
  console.log('updater ok');
  Module._load = origLoad;
})().catch(e => { console.error(e); process.exit(1); });
