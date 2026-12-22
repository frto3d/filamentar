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
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
      fs.renameSync(tmp, this.file);
    };
    if (immediate) write();
    else this._timer = setTimeout(write, 400);
  }

  snapshot() {
    const { runtime, cloud, updateToken, webKey, ...rest } = this.data; // webKey: zo starších verzií, nikam sa neposiela
    const out = JSON.parse(JSON.stringify(Object.assign(rest, { active: runtime.active })));
    // token Bambu účtu nikdy neopustí hlavný proces (ani v zálohe)
    out.cloud = cloud && cloud.token ? { loggedIn: true, email: cloud.email || '', region: cloud.region || 'global', expiresAt: cloud.expiresAt || null } : { loggedIn: false, region: (cloud && cloud.region) || 'global' };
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
    this.data[collection] = this.data[collection].filter(x => x.id !== id);
    this.save(); this._emit(collection);
    return true;
  }

  get(collection, id) { return this.data[collection].find(x => x.id === id) || null; }

  replaceAll(newData) {
    const keepRuntime = this.data.runtime;
    const keepCloud = this.data.cloud;
    const keepUpdateToken = this.data.updateToken;
    this.data = this._migrate(Object.assign({}, newData));
    this.data.runtime = keepRuntime;
    this.data.cloud = keepCloud || null;
    this.data.updateToken = keepUpdateToken || null;
    this.save(true); this._emit('all');
  }

  /** Úprava viacerých záznamov naraz (napr. odpočet filamentu). */
  mutate(fn, kind) {
    fn(this.data);
    this.save(); this._emit(kind || 'all');
  }
}

module.exports = { Store, uid };
