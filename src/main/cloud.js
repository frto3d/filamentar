/*
 * Pripojenie cez Bambu Lab účet – rovnaká cesta, ktorú používa Bambu Studio a Bambu Handy.
 * Tlačiareň zostáva v bežnom (cloudovom) režime, nič sa na nej neprepína.
 *
 *  - prihlásenie: e-mail + heslo, potom e-mailový kód alebo kód z autentifikátora (2FA)
 *    náhradne: prihlásenie na webe Bambu Lab v okne aplikácie alebo vložený token
 *  - token sa ukladá zašifrovaný systémom (Windows DPAPI / macOS Keychain), heslo sa neukladá nikdy
 *  - stav tlačiarne: MQTT na us.mqtt.bambulab.com:8883, používateľ u_<uid>, heslo = token
 *  - spotreba filamentu: jeden dopyt na zoznam úloh za tlač (nie pri každej správe – Bambu Lab
 *    žiada tretie strany, aby cloud nepreťažovali)
 *
 * Tretie aplikácie smú cez cloud tlačiareň iba sledovať – ovládanie, kamera a spúšťanie tlače
 * idú len cez oficiálne aplikácie alebo cez LAN + Developer Mode.
 */
const { slotFromGlobal } = require('../shared/models');

const REGIONS = {
  global: { api: 'https://api.bambulab.com', web: 'https://bambulab.com', mqtt: 'us.mqtt.bambulab.com' },
  china: { api: 'https://api.bambulab.cn', web: 'https://bambulab.cn', mqtt: 'cn.mqtt.bambulab.com' }
};

const MODEL_MAP = [
  [/^X1\s*-?\s*CARBON|^X1C|BL-P001/i, 'X1C'], [/^X1E|C13/i, 'X1E'], [/^X1\b|BL-P002/i, 'X1'],
  [/^P1S|C12/i, 'P1S'], [/^P1P|C11/i, 'P1P'], [/^P2S/i, 'P2S'],
  [/^A1\s*-?\s*MINI|^N1$/i, 'A1 mini'], [/^A2\s*L/i, 'A2L'], [/^A1\b|^N2S$/i, 'A1'],
  [/^H2D\s*PRO/i, 'H2D Pro'], [/^H2D|^O1D/i, 'H2D'], [/^H2S/i, 'H2S'], [/^H2C/i, 'H2C'], [/^H3C/i, 'H3C'], [/^P3C/i, 'P3C'], [/^X2D/i, 'X2D']
];

function mapModel(product, code) {
  for (const s of [product, code]) {
    if (!s) continue;
    const hit = MODEL_MAP.find(([re]) => re.test(String(s).trim()));
    if (hit) return hit[1];
  }
  return 'Iný';
}

const norm = s => String(s || '').toLowerCase().replace(/\.gcode\.3mf$|\.3mf$|\.gcode$/i, '').replace(/[^a-z0-9]+/g, '');
const hex6 = c => { const h = String(c || '').replace('#', ''); return h.length >= 6 ? '#' + h.slice(0, 6).toUpperCase() : '#999999'; };

class BambuCloud {
  /**
   * @param deps.store      Store (údaje sa ukladajú do store.data.cloud)
   * @param deps.fetch      fetch(url, init) – v aplikácii session.fetch (sieť Chromia), v testoch náhrada
   * @param deps.encrypt    text → reťazec na uloženie
   * @param deps.decrypt    reťazec → text
   * @param deps.getCookie  async (name) → hodnota cookie z prihlasovacej relácie (pre 2FA a web)
   * @param deps.userAgent  identifikácia aplikácie
   */
  constructor(deps) {
    this.store = deps.store;
    this.fetch = deps.fetch;
    this.encrypt = deps.encrypt || (s => s);
    this.decrypt = deps.decrypt || (s => s);
    this.getCookie = deps.getCookie || (async () => null);
    this.userAgent = deps.userAgent || 'Filamentar/1.0';
    this.cache = null;
  }

  get account() { return this.store.data.cloud || null; }
  region() { return REGIONS[(this.account && this.account.region) || this.pendingRegion || 'global'] || REGIONS.global; }

  status() {
    const a = this.account;
    if (!a || !(a.token || this.memToken)) return { loggedIn: false, region: (a && a.region) || 'global' };
    return { loggedIn: true, email: a.email || '', uid: a.uid, region: a.region || 'global', expiresAt: a.expiresAt || null, savedAt: a.savedAt, sessionOnly: !a.token };
  }

  token() {
    const a = this.account;
    if (!a) return null;
    if (!a.token) return this.memToken || null; // systém nevie šifrovať: token len v pamäti, do vypnutia aplikácie
    try { return this.decrypt(a.token) || null; } catch (e) { return null; }
  }

  mqttCredentials() {
    const a = this.account; const t = this.token();
    if (!a || !t || !a.uid) return null;
    return { host: (REGIONS[a.region] || REGIONS.global).mqtt, username: 'u_' + a.uid, password: t };
  }

  async request(method, path, body, opts) {
    opts = opts || {};
    const base = opts.web ? this.region().web : this.region().api;
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': this.userAgent };
    const tok = opts.token !== undefined ? opts.token : this.token();
    if (tok && opts.auth !== false) headers.Authorization = 'Bearer ' + tok;
    let res;
    try {
      res = await this.fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw new Error('Bambu cloud je nedostupný. Skontroluj pripojenie na internet.');
    }
    let json = null;
    const text = await res.text();
    try { json = text ? JSON.parse(text) : {}; } catch (e) { json = null; }
    if (res.status === 401) { const err = new Error('Prihlásenie vypršalo. Prihlás sa do Bambu účtu znova.'); err.code = 401; throw err; }
    if (!json) {
      if (/cloudflare|challenge/i.test(text)) throw new Error('Bambu cloud dočasne odmietol prihlásenie z aplikácie. Skús „Prihlásiť cez web Bambu Lab“.');
      throw new Error(`Bambu cloud vrátil neočakávanú odpoveď (HTTP ${res.status}).`);
    }
    if (!res.ok && !opts.allowError) {
      const msg = json.error || json.message || `HTTP ${res.status}`;
      throw new Error(humanError(msg));
    }
    return { status: res.status, json };
  }

  /** Krok 1: e-mail a heslo. */
  async login(email, password, region) {
    this.pendingRegion = region || 'global';
    this.pendingEmail = email;
    const { status, json } = await this.request('POST', '/v1/user-service/user/login', { account: email, password }, { auth: false, allowError: true });
    if (json.accessToken) return this.finish(json.accessToken, email, json.expiresIn);
    if (json.loginType === 'verifyCode') {
      try { await this.request('POST', '/v1/user-service/user/sendemail/code', { email, type: 'codeLogin' }, { auth: false, allowError: true }); } catch (e) { /* kód mohol prísť aj tak */ }
      return { status: 'code', message: `Bambu Lab poslal overovací kód na ${email}.` };
    }
    if (json.loginType === 'tfa') {
      this.pendingTfaKey = json.tfaKey;
      return { status: 'tfa', message: 'Zadaj 6-miestny kód z autentifikačnej aplikácie.' };
    }
    return { status: 'error', message: humanError(json.error || json.message || `HTTP ${status}`) };
  }

  /** Krok 2a: kód z e-mailu. */
  async loginWithCode(code) {
    const email = this.pendingEmail;
    const { json } = await this.request('POST', '/v1/user-service/user/login', { account: email, code: String(code).trim() }, { auth: false, allowError: true });
    if (json.accessToken) return this.finish(json.accessToken, email, json.expiresIn);
    return { status: 'error', message: humanError(json.error || json.message || 'Kód nesedí alebo vypršal.') };
  }

  /** Krok 2b: kód z autentifikátora (2FA). Token príde ako cookie „token“. */
  async loginWithTfa(code) {
    const { json } = await this.request('POST', '/api/sign-in/tfa', { tfaKey: this.pendingTfaKey, tfaCode: String(code).trim() }, { web: true, auth: false, allowError: true });
    const tok = (json && (json.accessToken || json.token)) || await this.getCookie('token');
    if (tok) return this.finish(tok, this.pendingEmail);
    return { status: 'error', message: humanError((json && (json.error || json.message)) || 'Kód nesedí alebo vypršal.') };
  }

  /** Token získaný iným spôsobom (web, ručné vloženie). */
  async loginWithToken(token, email, region) {
    if (region) this.pendingRegion = region;
    return this.finish(String(token).trim(), email || this.pendingEmail || '');
  }

  async finish(token, email, expiresIn) {
    const { json } = await this.request('GET', '/v1/design-user-service/my/preference', null, { token });
    const uid = json && (json.uid || (json.data && json.data.uid));
    if (!uid) return { status: 'error', message: 'Z Bambu účtu sa nepodarilo zistiť ID používateľa.' };
    const now = Date.now();
    // nešifrovaný token sa na disk nezapíše – bez systémového šifrovania platí len do vypnutia aplikácie
    const enc = this.encrypt(token);
    this.memToken = enc ? null : token;
    this.store.data.cloud = {
      email: email || (json.email || ''), uid: String(uid), region: this.pendingRegion || 'global',
      token: enc || '', savedAt: new Date(now).toISOString(),
      expiresAt: expiresIn ? new Date(now + Number(expiresIn) * 1000).toISOString() : new Date(now + 85 * 86400000).toISOString()
    };
    this.cache = null;
    this.store.save(true);
    this.store._emit('cloud');
    return { status: 'ok', message: enc ? 'Prihlásené.' : 'Prihlásené do vypnutia aplikácie – systém neponúka bezpečné uloženie prihlásenia.' };
  }

  logout() {
    const region = this.account && this.account.region;
    this.memToken = null;
    this.store.data.cloud = region ? { region } : null;
    this.store.save(true);
    this.store._emit('cloud');
  }

  /** Tlačiarne priradené k účtu. */
  async devices() {
    const { json } = await this.request('GET', '/v1/iot-service/api/user/bind');
    return (json.devices || []).map(d => ({
      serial: d.dev_id, name: d.name, online: !!d.online, printStatus: d.print_status,
      product: d.dev_product_name, code: d.dev_model_name, model: mapModel(d.dev_product_name, d.dev_model_name),
      accessCode: d.dev_access_code || '', nozzle: d.nozzle_diameter
    }));
  }

  /** Posledné úlohy tlačiarne – volá sa najviac raz za tlač. */
  async tasks(serial, limit) {
    const q = `?deviceId=${encodeURIComponent(serial)}&limit=${limit || 5}`;
    const { json } = await this.request('GET', '/v1/user-service/my/tasks' + q);
    return json.hits || [];
  }

  /**
   * Odpracované hodiny tlačiarne z celej histórie tlačí v Bambu cloude.
   * Zoznam úloh sa stránkuje parametrom „after“ (id poslednej úlohy). Bežiaca tlač
   * (koniec do minúty od začiatku) sa nepočíta – pripočíta ju okno podľa živého stavu.
   */
  async printHours(serial, afterMs) {
    const LIMIT = 100, MAX_PAGES = 50;
    let after = null, seconds = 0, count = 0, since = null, secondsAfter = 0, countAfter = 0;
    const seen = new Set();
    for (let page = 0; page < MAX_PAGES; page++) {
      const q = `?deviceId=${encodeURIComponent(serial)}&limit=${LIMIT}` + (after !== null ? `&after=${encodeURIComponent(after)}` : '');
      const { json } = await this.request('GET', '/v1/user-service/my/tasks' + q);
      const hits = (json && json.hits) || [];
      let added = 0;
      hits.forEach(t => {
        if (t.deviceId && t.deviceId !== serial) return;
        const key = t.id !== undefined ? String(t.id) : JSON.stringify([t.startTime, t.title]);
        if (seen.has(key)) return;
        seen.add(key); added++;
        const start = t.startTime ? new Date(t.startTime).getTime() : 0;
        const end = t.endTime ? new Date(t.endTime).getTime() : 0;
        const est = Number(t.costTime) || 0;
        if (start && end && end - start < 60000) return; // ešte tlačí
        let dur = start && end && end > start ? (end - start) / 1000 : est;
        if (est > 0 && dur > est * 1.5) dur = est; // dlhé pozastavenie nie je opotrebenie
        if (!(dur > 0)) return;
        seconds += dur; count++;
        if (start && (!since || start < since)) since = start;
        if (afterMs && (end || start) > afterMs) { secondsAfter += dur; countAfter++; }
      });
      if (hits.length < LIMIT || !added) break;
      const last = hits[hits.length - 1];
      if (last.id === undefined || String(last.id) === String(after)) break;
      after = last.id;
    }
    return { hours: Math.round(seconds / 36) / 100, count, since: since ? new Date(since).toISOString() : null, hoursAfter: Math.round(secondsAfter / 36) / 100, countAfter };
  }

  /**
   * Nájde úlohu zodpovedajúcu práve tlačenému súboru a vráti spotrebu po filamentoch.
   * Prednostne podľa čísla úlohy, ktoré hlási tlačiareň (task_id / subtask_id). Bez neho len úloha
   * s rovnakým názvom, ktorá začala blízko začiatku tlače – nikdy staršia, už skončená tlač
   * (tá by mala iný filament a spotreba by sa odpočítala z inej cievky).
   */
  async printInfo(printer, act) {
    const hits = await this.tasks(printer.serial, 10);
    const target = norm(act.name);
    const ids = new Set((act.taskIds || []).map(String).filter(v => v && v !== '0'));
    let t = null;
    if (ids.size) {
      t = hits.find(x => ids.has(String(x.id))) || null;
    } else {
      let best = null;
      hits.forEach(x => {
        if (x.deviceId && x.deviceId !== printer.serial) return;
        const title = norm(x.title || x.designTitle);
        const start = x.startTime ? new Date(x.startTime).getTime() : 0;
        const end = x.endTime ? new Date(x.endTime).getTime() : 0;
        if (!start) return;
        const dt = Math.abs(start - act.startedAt) / 60000;
        if (dt > 20) return; // iná tlač
        if (end && end - start > 60000 && end < act.startedAt - 60000) return; // skončila skôr, než táto začala
        let score = 5 - dt / 5;
        if (title && target && (title === target || title.startsWith(target) || target.startsWith(title))) score += 10;
        if (!best || score > best.score) best = { x, score };
      });
      t = best ? best.x : null;
    }
    if (!t) return null;
    // slot filamentu: rozhoduje plošné číslo 'ams' (0–15 = AMS 1–4 po 4 slotoch, 16–23 = AMS HT,
    // 28–36 = AMS 3H, 37–43 = AMS 3P, 254/255 = externá);
    // amsId/slotId len keď 'ams' chýba – pri novších tlačiarňach (napr. P2S) bývajú len nulové
    const slotOf = m => {
      const a = m.ams !== undefined && m.ams !== null && m.ams !== '' ? Number(m.ams) : NaN;
      if (Number.isFinite(a)) {
        if (a >= 0 && a < 16) return { unit: String(Math.floor(a / 4)), tray: String(a % 4) };
        if (a >= 16 && a < 24) return { unit: String(128 + a - 16), tray: '0' };
        if (a >= 28 && a < 44) { const s = slotFromGlobal(a); return { unit: s.unit, tray: s.tray }; } // AMS 3H 28–36, AMS 3P 37–43
        if (a === 254 || a === 255) return { unit: null, tray: null };
      }
      const u = m.amsId !== undefined && m.amsId !== null ? Number(m.amsId) : NaN;
      const sl = m.slotId !== undefined && m.slotId !== null ? Number(m.slotId) : NaN;
      if (Number.isFinite(u) && u < 254 && Number.isFinite(sl)) return { unit: String(u), tray: String(sl) };
      return { unit: null, tray: null };
    };
    const filaments = (t.amsDetailMapping || []).map((m, i) => Object.assign({ idx: i, m }, slotOf(m))).filter(x => Number(x.m.weight) > 0).map(x => ({
      id: x.idx + 1,
      type: x.m.targetFilamentType || x.m.filamentType || 'PLA',
      color: hex6(x.m.targetColor || x.m.sourceColor),
      usedG: Number(x.m.weight) || 0,
      unit: x.unit, tray: x.tray, of: (t.amsDetailMapping || []).length,
      raw: { ams: x.m.ams, amsId: x.m.amsId, slotId: x.m.slotId }
    }));
    const lh = await this.layerHeightOf(t).catch(() => null);
    return { taskId: t.id, title: t.title || t.designTitle, weightG: Number(t.weight) || filaments.reduce((a, f) => a + f.usedG, 0), timeS: Number(t.costTime) || 0, filaments, cover: t.cover || null,
      layerHeight: lh ? lh.layerHeight : null, firstLayerHeight: lh ? lh.firstLayerHeight : null };
  }

  /**
   * Výška vrstvy tlače z nastavení, s ktorými sa v Bambu Studiu narezalo. Úloha ju priamo nemá:
   * skúsi pole sliceCfg úlohy, potom nastavenia profilu úlohy v cloude (project_settings.config).
   */
  async layerHeightOf(t) {
    const pick = cfg => {
      const lh = Number(cfg && cfg.layer_height);
      return lh > 0 && lh < 2 ? { layerHeight: lh, firstLayerHeight: Number(cfg.initial_layer_print_height) || null } : null;
    };
    const fromText = txt => {
      const m = /"?layer_height"?\s*[:=]\s*"?([\d.]+)/.exec(String(txt || ''));
      const f = /"?initial_layer_print_height"?\s*[:=]\s*"?([\d.]+)/.exec(String(txt || ''));
      return m ? pick({ layer_height: m[1], initial_layer_print_height: f ? f[1] : null }) : null;
    };
    if (t.sliceCfg) {
      const r = typeof t.sliceCfg === 'object' ? (pick(t.sliceCfg) || fromText(JSON.stringify(t.sliceCfg))) : fromText(t.sliceCfg);
      if (r) return r;
    }
    if (!t.profileId) return null;
    const q = t.modelId ? '?model_id=' + encodeURIComponent(t.modelId) : '';
    const { json } = await this.request('GET', `/v1/iot-service/api/user/profile/${encodeURIComponent(t.profileId)}${q}`, null, { allowError: true });
    const ctx = (json && (json.context || (json.profile && json.profile.context))) || {};
    const conf = (ctx.configs || []).find(c => /project_settings/i.test(String(c.name || ''))) || null;
    if (!conf || !/^https:\/\//i.test(String(conf.url || ''))) return null;
    const res = await this.fetch(conf.url, { method: 'GET' });
    if (!res.ok) return null;
    const text = await res.text();
    try { return pick(JSON.parse(text)); } catch (e) { return fromText(text); }
  }
}

function humanError(msg) {
  const m = String(msg || '');
  if (/password|incorrect|wrong|invalid account/i.test(m)) return 'Nesprávny e-mail alebo heslo.';
  if (/code/i.test(m) && /(invalid|expired|wrong|incorrect)/i.test(m)) return 'Kód nesedí alebo vypršal. Vypýtaj si nový.';
  if (/too many|frequent|limit/i.test(m)) return 'Príliš veľa pokusov. Počkaj pár minút a skús to znova.';
  if (/not exist|not found|no account/i.test(m)) return 'Účet s týmto e-mailom neexistuje.';
  return m || 'Prihlásenie zlyhalo.';
}

module.exports = { BambuCloud, REGIONS, mapModel, humanError };
