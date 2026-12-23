/*
 * Úložisko dát – jeden JSON súbor v priečinku používateľských dát aplikácie.
 * Zápis je atomický (dočasný súbor + premenovanie) a raz denne sa robí záloha.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const models = require('../shared/models');

const COLLECTIONS = ['printers', 'spools', 'jobs', 'shopping', 'library', 'supplies'];
const SCHEMA_VERSION = 1;

/** Tlačiareň pre okno a zálohu: bez tajných údajov. */
function publicPrinter(p) {
  const { accessCode, tlsPins, ...rest } = p;
  return Object.assign(rest, { hasAccessCode: !!accessCode });
}

function uid(prefix) {
  return (prefix || '') + crypto.randomBytes(6).toString('hex');
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'filamentar-data.json');
    this.backupDir = path.join(dir, 'zalohy');
    this.data = null;
    this._timer = null;
    this.listeners = new Set();
  }

  load() {
    fs.mkdirSync(this.dir, { recursive: true });
    let data = null;
    if (fs.existsSync(this.file)) {
      try { data = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
      catch (e) {
        const broken = this.file + '.poskodeny-' + Date.now();
        fs.copyFileSync(this.file, broken);
        data = this._latestBackup();
      }
    }
    this.data = this._migrate(data || {});
    this._backupDaily();
    return this.data;
  }

  _latestBackup() {
    try {
      const files = fs.readdirSync(this.backupDir).filter(f => f.endsWith('.json')).sort();
      if (!files.length) return null;
      return JSON.parse(fs.readFileSync(path.join(this.backupDir, files[files.length - 1]), 'utf8'));
    } catch (e) { return null; }
  }

  _migrate(d) {
    d.version = SCHEMA_VERSION;
    d.settings = Object.assign({}, models.DEFAULT_SETTINGS, d.settings || {});
    // prístup z tabletu bol vo verziách 1.7–1.8, teraz je aplikácia len v počítači
    delete d.settings.webAccess; delete d.webKey;
    delete d.updateToken; // kľúč na aktualizácie zo súkromného repozitára už netreba – repozitár je verejný
    d.settings.tariff = Object.assign({}, models.DEFAULT_SETTINGS.tariff, d.settings.tariff || {});
    COLLECTIONS.forEach(c => { if (!Array.isArray(d[c])) d[c] = []; });
    d.runtime = d.runtime || { active: {} };
    d.runtime.active = d.runtime.active || {};
    d.meta = d.meta || { created: new Date().toISOString(), spoolCounter: 0 };
    d.spools.forEach(s => {
      if (!s.code) s.code = this._nextSpoolCode(d);
      // do 1.20 sa sloty AMS 3P / 3H volali podľa čísla jednotky („AMS 34·1“)
      const m = /^AMS 3([34])·(\d)$/.exec(s.location || '');
      if (m) s.location = models.slotLabel(Number(m[1]) + 29, Number(m[2]) - 1);
    });
    // od 1.24 gramy odpočítava vždy Filamentár: cievky, z ktorých už odpočítaval, neprepíše prvý údaj z AMS
    if (!d.meta.gramsV124) {
      const own = new Set((d.jobs || []).flatMap(j => (Array.isArray(j.deducted) ? j.deducted : []).map(x => x.spoolId)));
      d.spools.forEach(s => { if (own.has(s.id)) s.ownRemaining = true; });
      d.meta.gramsV124 = true;
    }
    d.supplies.forEach(models.liftSupplyCode); // kód a veľkosť balenia z poznámky do vlastných políčok
    return d;
  }

  _nextSpoolCode(d) {
    d = d || this.data;
    d.meta.spoolCounter = (d.meta.spoolCounter || 0) + 1;
    return 'F-' + String(d.meta.spoolCounter).padStart(3, '0');
  }

  _backupDaily() {
    try {
      fs.mkdirSync(this.backupDir, { recursive: true });
      const today = new Date().toISOString().slice(0, 10);
      const target = path.join(this.backupDir, `filamentar-${today}.json`);
      if (!fs.existsSync(target) && fs.existsSync(this.file)) fs.copyFileSync(this.file, target);
      const files = fs.readdirSync(this.backupDir).filter(f => f.endsWith('.json')).sort();
      files.slice(0, Math.max(0, files.length - 14)).forEach(f => fs.unlinkSync(path.join(this.backupDir, f)));
    } catch (e) { /* záloha nie je kritická */ }
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit(kind) { this.listeners.forEach(fn => { try { fn(kind); } catch (e) { /* */ } }); }

  save(immediate) {
    clearTimeout(this._timer);
    const write = () => {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1), { mode: 0o600 }); // číta ho len tento používateľ
      fs.renameSync(tmp, this.file);
    };
    if (immediate) write();
    else this._timer = setTimeout(write, 400);
  }

  snapshot() {
    const { runtime, cloud, updateToken, webKey, ...rest } = this.data; // updateToken, webKey: zo starších verzií, nikam sa neposielajú
    const out = JSON.parse(JSON.stringify(Object.assign(rest, { active: runtime.active })));
    // token Bambu účtu nikdy neopustí hlavný proces (ani v zálohe)
    // ani prístupové kódy a odtlačky certifikátov tlačiarní – okno vie len to, či je kód uložený
    out.printers = (out.printers || []).map(publicPrinter);
    out.cloud = cloud && (cloud.token || cloud.uid) ? { loggedIn: true, email: cloud.email || '', region: cloud.region || 'global', expiresAt: cloud.expiresAt || null } : { loggedIn: false, region: (cloud && cloud.region) || 'global' };
    return out;
  }

  setSettings(patch) {
    this.data.settings = Object.assign({}, this.data.settings, patch);
    this.save(); this._emit('settings');
    return this.data.settings;
  }

  upsert(collection, item) {
    if (!COLLECTIONS.includes(collection)) throw new Error('Neznáma kolekcia ' + collection);
    const list = this.data[collection];
    const now = new Date().toISOString();
    if (!item.id) {
      item.id = uid(collection === 'supplies' ? 'd' : collection[0]);
      item.created = now;
      if (collection === 'spools' && !item.code) item.code = this._nextSpoolCode();
      list.push(item);
    } else {
      const i = list.findIndex(x => x.id === item.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], item);
      else { if (collection === 'spools' && !item.code) item.code = this._nextSpoolCode(); list.push(item); }
    }
    const saved = list.find(x => x.id === item.id);
    saved.updated = now;
    this.save(); this._emit(collection);
    return saved;
  }

  remove(collection, id) {
    if (!COLLECTIONS.includes(collection)) throw new Error('Neznáma kolekcia ' + collection);
    this.data[collection] = this.data[collection].filter(x => x.id !== id);
    this.save(); this._emit(collection);
    return true;
  }

  get(collection, id) { return this.data[collection].find(x => x.id === id) || null; }

  replaceAll(newData) {
    const keepRuntime = this.data.runtime;
    const keepCloud = this.data.cloud;
    // záloha neobsahuje prístupové kódy ani cesty k programom – pri tých istých tlačiarňach ostanú terajšie
    const old = new Map(this.data.printers.map(p => [p.id, p]));
    const local = { ffmpegPath: this.data.settings.ffmpegPath || '', watchFolder: this.data.settings.watchFolder || '' };
    this.data = this._migrate(Object.assign({}, newData));
    this.data.runtime = keepRuntime;
    this.data.cloud = keepCloud || null;
    Object.assign(this.data.settings, local);
    this.data.printers.forEach(p => {
      delete p.hasAccessCode; delete p.tlsPins;
      const o = old.get(p.id);
      if (!o || o.serial !== p.serial) return;
      if (!p.accessCode && o.accessCode) p.accessCode = o.accessCode;
      if (o.tlsPins) p.tlsPins = o.tlsPins;
    });
    this.save(true); this._emit('all');
  }

  /**
   * Prístupové kódy uložené staršou verziou nešifrovane: zašifruje ich v dátach, v denných zálohách
   * aj v kópiách poškodeného súboru. @param secret modul secrets
   */
  secureCodes(secret) {
    if (!secret.available()) return 0;
    let n = 0;
    this.data.printers.forEach(p => {
      if (!p.accessCode || secret.isEncrypted(p.accessCode)) return;
      const enc = secret.encrypt(p.accessCode);
      if (enc) { p.accessCode = enc; n++; }
    });
    if (n) this.save(true);
    const scrub = file => {
      try {
        const out = secret.scrubText(fs.readFileSync(file, 'utf8'));
        if (!out) return;
        fs.writeFileSync(file + '.tmp', out, { mode: 0o600 });
        fs.renameSync(file + '.tmp', file);
        n++;
      } catch (e) { /* zálohu, ktorá sa nedá prečítať, necháme tak */ }
    };
    try { fs.readdirSync(this.backupDir).filter(f => /^filamentar-[\d-]+\.json$/.test(f)).forEach(f => scrub(path.join(this.backupDir, f))); } catch (e) { /* */ }
    try { fs.readdirSync(this.dir).filter(f => /^filamentar-data\.json\.poskodeny-\d+$/.test(f)).forEach(f => scrub(path.join(this.dir, f))); } catch (e) { /* */ }
    return n;
  }

  /** Úprava viacerých záznamov naraz (napr. odpočet filamentu). */
  mutate(fn, kind) {
    fn(this.data);
    this.save(); this._emit(kind || 'all');
  }
}

module.exports = { Store, uid, publicPrinter };
