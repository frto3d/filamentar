/*
 * Pripojenie k Bambu Lab tlačiarni v lokálnej sieti cez MQTT (TLS, port 8883).
 * Používateľ: bblp, heslo: prístupový kód (Access Code) z displeja tlačiarne.
 * Témy: device/<SÉRIOVÉ ČÍSLO>/report (stav) a device/<SÉRIOVÉ ČÍSLO>/request (príkazy).
 * Protokol podľa komunitnej dokumentácie OpenBambuAPI.
 */
const { EventEmitter } = require('events');
const mqtt = require('mqtt');
const lan = require('./lan');
const { RACK_AMS, slotGlobal, STATE_LABELS } = require('../shared/models');

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function deepMerge(target, src) {
  for (const k of Object.keys(src)) {
    const v = src[k];
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  }
  return target;
}

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/** Slot bez údajov o filamente: { id } alebo { id, state }. */
const bareTray = t => Object.keys(t).every(k => k === 'id' || k === 'state');

/** Zlúči jeden slot zo správy so zapamätaným slotom. */
function mergeTray(cur, t) {
  // holý { id } = slot sa vyprázdnil (staré údaje o filamente už neplatia)
  if (bareTray(t)) return t.state === undefined ? { id: t.id } : Object.assign(cur || { id: t.id }, { state: t.state });
  return Object.assign(cur || {}, t);
}

/**
 * Zlúčenie AMS z priebežnej správy. P1 a A1 posielajú len zmeny – jednotku alebo slot často
 * len s niekoľkými poľami. Zlučuje sa preto po jednotkách a slotoch podľa id, pole po poli
 * (rovnako ako Bambu Studio), aby zmena jedného slotu nezmazala ostatné.
 */
function mergeAms(target, src) {
  for (const k of Object.keys(src)) {
    const v = src[k];
    if (k === 'ams' && Array.isArray(v)) {
      const units = Array.isArray(target.ams) ? target.ams : (target.ams = []);
      v.forEach(u => {
        if (!isObj(u) || u.id === undefined) return;
        let cur = units.find(x => String(x.id) === String(u.id));
        if (!cur) { cur = { id: u.id }; units.push(cur); }
        for (const uk of Object.keys(u)) {
          if (uk === 'tray' && Array.isArray(u.tray)) {
            const trays = Array.isArray(cur.tray) ? cur.tray : (cur.tray = []);
            u.tray.forEach(t => {
              if (!isObj(t) || t.id === undefined) return;
              const i = trays.findIndex(x => String(x.id) === String(t.id));
              const next = mergeTray(i >= 0 ? trays[i] : null, t);
              if (i >= 0) trays[i] = next; else trays.push(next);
            });
            trays.sort((a, b) => Number(a.id) - Number(b.id));
          } else if (isObj(u[uk]) && isObj(cur[uk])) deepMerge(cur[uk], u[uk]);
          else cur[uk] = u[uk];
        }
      });
      units.sort((a, b) => Number(a.id) - Number(b.id));
    } else if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  }
  return target;
}

/**
 * Zlúčenie správy push_status so zapamätaným stavom. Celý stav (msg 0, odpoveď na pushall)
 * nahradí AMS celé, priebežná zmena (msg 1) sa zlúči po slotoch.
 */
function mergeStatus(raw, p) {
  const full = p.msg === undefined || Number(p.msg) === 0;
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (k === 'ams' && isObj(v) && !full && isObj(raw.ams)) mergeAms(raw.ams, v);
    else if (k === 'vt_tray' && isObj(v) && !full) raw.vt_tray = mergeTray(isObj(raw.vt_tray) ? raw.vt_tray : null, v);
    else if (k === 'vir_slot' && Array.isArray(v) && !full && Array.isArray(raw.vir_slot)) {
      // priebežná zmena externých cievok: zlúčiť podľa id
      v.forEach(x => {
        if (!isObj(x) || x.id === undefined) return;
        const i = raw.vir_slot.findIndex(y => isObj(y) && String(y.id) === String(x.id));
        if (i >= 0) raw.vir_slot[i] = mergeTray(raw.vir_slot[i], x); else raw.vir_slot.push(x);
      });
    }
    else if (isObj(v) && isObj(raw[k])) deepMerge(raw[k], v);
    else raw[k] = v;
  }
  return full;
}

/** Ktoré sloty fyzicky obsahujú cievku: bit = plošné číslo slotu (bežné AMS id 0–7, AMS 3H od 28, AMS 3P od 37). */
function existBit(amsRoot, unitId, trayId, trayCount) {
  if (amsRoot.tray_exist_bits === undefined) return null;
  const u = Number(unitId), t = Number(trayId);
  const rack = RACK_AMS[u];
  if (rack ? !(t >= 0 && t < rack.slots) : trayCount > 4 || !(u >= 0 && u <= 7) || !(t >= 0 && t <= 3)) return null;
  const bits = parseInt(String(amsRoot.tray_exist_bits), 16);
  if (!Number.isFinite(bits)) return null;
  // staršie zápisy bez bitov pre túto jednotku (kratšia maska) nič nehovoria o obsadenosti
  if (rack && bits < Math.pow(2, rack.base)) return null;
  return Math.floor(bits / Math.pow(2, rack ? rack.base + t : u * 4 + t)) % 2 === 1;
}

/**
 * Aktívny slot ako plošné číslo (models.slotGlobal). Tlačiarne s AMS 3P / 3H posielajú v tray_now len číslo slotu
 * v tejto jednotke (P3C 0–6), presnejšie je extruder.info.snow (jednotka << 8 | slot).
 */
function activeSlot(amsRoot, dev) {
  if (amsRoot.tray_now === undefined || amsRoot.tray_now === null) return null;
  const raw = String(amsRoot.tray_now);
  const rackUnit = (Array.isArray(amsRoot.ams) ? amsRoot.ams : []).map(u => Number(u.id)).find(u => RACK_AMS[u]);
  if (rackUnit === undefined) return raw;
  const info = dev && dev.extruder && Array.isArray(dev.extruder.info) ? dev.extruder.info[0] : null;
  const snow = info ? num(info.snow) : null;
  if (snow !== null && snow !== 0xFF && snow !== 0xFFFF) {
    const unit = snow >> 8;
    if (unit >= 254) return '254';
    if (RACK_AMS[unit] || unit < 4 || unit >= 128) return slotGlobal(unit, snow & 0xFF);
  }
  const n = Number(raw);
  return n >= 0 && n < RACK_AMS[rackUnit].slots ? slotGlobal(rackUnit, n) : raw;
}

/** H2D a novšie posielajú teploty zbalené: dolných 16 bitov aktuálna, horných 16 cieľová. */
function unpackTemp(v) {
  const n = num(v);
  if (n === null) return { cur: null, target: null };
  if (n > 0xFFFF) return { cur: n & 0xFFFF, target: (n >> 16) & 0xFFFF };
  return { cur: n, target: null };
}

function hmsCode(h) {
  const a = num(h.attr) || 0, c = num(h.code) || 0;
  const hex = x => (x >>> 0).toString(16).toUpperCase().padStart(4, '0');
  return `${hex(a >>> 16)}_${hex(a & 0xFFFF)}_${hex(c >>> 16)}_${hex(c & 0xFFFF)}`;
}

function normalizeTrayColor(c) {
  if (!c || typeof c !== 'string') return null;
  const h = c.replace('#', '');
  if (h.length < 6) return null;
  if (/^0{8}$/.test(h.slice(0, 8))) return null; // 00000000 = farba nenastavená
  return '#' + h.slice(0, 6).toUpperCase();
}

function summarize(raw) {
  const p = raw.print || {};
  const dev = p.device || {};
  let nozzle = { cur: num(p.nozzle_temper), target: num(p.nozzle_target_temper) };
  let nozzle2 = null;
  if (nozzle.cur === null && dev.extruder && Array.isArray(dev.extruder.info)) {
    const info = dev.extruder.info;
    nozzle = unpackTemp(info[0] && info[0].temp);
    if (info[1]) nozzle2 = unpackTemp(info[1].temp);
  }
  let bed = { cur: num(p.bed_temper), target: num(p.bed_target_temper) };
  if (bed.cur === null && dev.bed && dev.bed.info) bed = unpackTemp(dev.bed.info.temp);
  let chamber = num(p.chamber_temper);
  if (chamber === null && dev.ctc && dev.ctc.info) chamber = unpackTemp(dev.ctc.info.temp).cur;

  // AMS počíta zostatok originálnych cievok len pri zapnutom „Update remaining capacity“ (home_flag, bit 0x80).
  // Keď je vypnuté, percentá neplatia (ostávajú napr. na 100 %) – zostatok potom počíta Filamentár po gramoch.
  const homeFlag = num(p.home_flag);
  const remainTracking = homeFlag === null ? null : ((homeFlag >>> 0) & 0x80) !== 0;

  const amsRoot = p.ams || {};
  const ams = (Array.isArray(amsRoot.ams) ? amsRoot.ams : []).map(u => ({
    id: String(u.id),
    humidity: u.humidity_raw !== undefined ? num(u.humidity_raw) : num(u.humidity),
    humidityIsLevel: u.humidity_raw === undefined,
    temp: num(u.temp),
    trays: (Array.isArray(u.tray) ? u.tray : []).map((t, i, all) => {
      const present = existBit(amsRoot, u.id, t.id, all.length);
      // v slote je cievka, ale tlačiareň o nej nič nevie (bez RFID a nenastavená v tlačiarni)
      const unknown = present === true && !t.tray_type;
      return {
      id: String(t.id),
      empty: present === false || (!t.tray_type && !unknown),
      unknown,
      type: present === false ? '' : (t.tray_type || ''),
      sub: t.tray_sub_brands || '',
      color: normalizeTrayColor(t.tray_color),
      colors: Array.isArray(t.cols) ? t.cols.map(normalizeTrayColor).filter(Boolean) : [],
      // zostatok v % vie AMS len pri originálnych cievkach s RFID; inak 0 znamená „nevie“
      remain: remainTracking === false ? -1 : (t.tray_uuid && !/^0+$/.test(t.tray_uuid)) || (t.tag_uid && !/^0+$/.test(t.tag_uid)) ? num(t.remain) : (num(t.remain) > 0 ? num(t.remain) : -1),
      uid: t.tray_uuid && !/^0+$/.test(t.tray_uuid) ? t.tray_uuid : (t.tag_uid && !/^0+$/.test(t.tag_uid) ? t.tag_uid : ''),
      weight: num(t.tray_weight),
      diameter: num(t.tray_diameter),
      tempMin: num(t.nozzle_temp_min), tempMax: num(t.nozzle_temp_max),
      profile: t.tray_info_idx || ''
      };
    })
  }));
  // externá cievka: starší firmvér posiela vt_tray, novší vir_slot (id 255 – hlavná, 254 – druhá pri dvoch tryskách)
  let ext = null;
  if (Array.isArray(p.vir_slot) && p.vir_slot.length) {
    const vs = p.vir_slot.filter(isObj);
    ext = vs.find(x => String(x.id) === '255' && x.tray_type) || vs.find(x => String(x.id) === '254' && x.tray_type) || vs.find(x => x.tray_type) || vs.find(x => String(x.id) === '255') || vs[0] || null;
  } else if (isObj(p.vt_tray)) ext = p.vt_tray;
  const vt = ext ? {
    id: '254', empty: !ext.tray_type, type: ext.tray_type || '', sub: ext.tray_sub_brands || '',
    color: normalizeTrayColor(ext.tray_color), remain: num(ext.remain) > 0 ? num(ext.remain) : -1, uid: '', weight: num(ext.tray_weight)
  } : null;

  const lights = Array.isArray(p.lights_report) ? p.lights_report : [];
  const chamberLight = lights.find(l => l.node === 'chamber_light');

  return {
    gcodeState: p.gcode_state || 'UNKNOWN',
    percent: num(p.mc_percent) ?? 0,
    remainingMin: num(p.mc_remaining_time) ?? 0,
    layer: num(p.layer_num) ?? 0,
    totalLayers: num(p.total_layer_num) ?? 0,
    stage: num(p.mc_print_stage),
    subStage: num(p.stg_cur),
    nozzle, nozzle2, bed, chamber,
    fanPart: num(p.cooling_fan_speed),
    speedLevel: num(p.spd_lvl),
    speedMag: num(p.spd_mag),
    subtaskName: p.subtask_name || '',
    gcodeFile: p.gcode_file || '',
    // ktorý slot tlačiareň použila pre ktorý filament projektu (novší firmvér, v celom stave):
    // hodnota = jednotka << 8 | slot, 65535 = filament sa nepoužíva, jednotka 254/255 = externá cievka
    mapping: Array.isArray(p.mapping) ? p.mapping.map(v => {
      const n = Number(v);
      if (!Number.isFinite(n) || n === 65535) return null;
      const unit = n >> 8, tray = n & 255;
      return unit >= 254 ? { unit: 'ext', tray: '254' } : { unit: String(unit), tray: String(tray) };
    }) : null,
    taskId: p.task_id !== undefined && p.task_id !== null ? String(p.task_id) : '',
    subtaskId: p.subtask_id !== undefined && p.subtask_id !== null ? String(p.subtask_id) : '',
    startTime: num(p.gcode_start_time),
    printError: num(p.print_error) || 0,
    hms: (Array.isArray(p.hms) ? p.hms : []).map(h => ({ code: hmsCode(h), attr: h.attr, raw: h.code })),
    wifi: p.wifi_signal || '',
    light: chamberLight ? chamberLight.mode : null,
    nozzleDiameter: p.nozzle_diameter || '',
    trayNow: activeSlot(amsRoot, dev),
    remainTracking,
    ams, vt,
    sdcard: p.sdcard
  };
}

/** Nastavenie MQTT podľa spôsobu pripojenia: priamo v sieti (LAN) alebo cez Bambu účet (cloud). */
function mqttTarget(cfg, cloudCreds) {
  if (cfg.connection === 'cloud') {
    if (!cfg.serial) return { error: 'Chýba sériové číslo tlačiarne.' };
    if (!cloudCreds) return { error: 'Nie si prihlásený do Bambu účtu. Otvor Tlačiarne → Bambu účet.' };
    return {
      url: `mqtts://${cloudCreds.host}:8883`, cloud: true,
      options: { username: cloudCreds.username, password: cloudCreds.password, rejectUnauthorized: true }
    };
  }
  const { ip, serial, accessCode } = cfg;
  if (!ip || !serial || !accessCode) return { error: 'Chýba IP adresa, sériové číslo alebo prístupový kód.' };
  try { lan.lanHost(ip); } catch (e) { return { error: e.message }; }
  // tlačiareň má vlastný certifikát – jeho odtlačok kontroluje lan.connectPinned pred odoslaním kódu
  return { cloud: false, host: ip, port: cfg.mqttPort || 8883, options: { username: 'bblp', password: accessCode } };
}

const MAX_MESSAGE = 8 * 1024 * 1024;
/** Správa z tlačiarne je cudzí vstup: kľúče, ktoré by prepísali vlastnosti objektov v aplikácii, sa vynechajú. */
const parseMessage = text => (/__proto__|constructor|prototype/.test(text)
  ? JSON.parse(text, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v)) : JSON.parse(text));

/** Žiadosti, ktoré tlačiareň nijako neovládajú. */
const STATUS_REQUEST = p => Object.keys(p).length === 1 && ((p.pushing && p.pushing.command === 'pushall') || (p.info && p.info.command === 'get_version'));

class PrinterConnection extends EventEmitter {
  /**
   * @param cfg   nastavenie tlačiarne (connection: 'lan' | 'cloud')
   * @param deps  { getCloudCredentials: () => { host, username, password } | null }
   */
  constructor(cfg, deps) {
    super();
    this.cfg = cfg;
    this.deps = deps || {};
    this.raw = { print: {} };
    this.status = 'disconnected';
    this.error = '';
    // vlastné čísla žiadostí – odpovede na príkazy Bambu Studia či Handy sa nás netýkajú
    this.seq = 7000000 + Math.floor(Math.random() * 1000000);
    this.sent = new Map();
    this.client = null;
    this.lastMessageAt = 0;
    this._pushTimer = null;
    this._watchdog = null;
    this._amsTimer = null;
    this._amsKey = '';
    this.lastFullAt = 0;
    this.lastPushAllAt = 0;
  }

  get id() { return this.cfg.id; }
  get isCloud() { return this.cfg.connection === 'cloud'; }
  /** Cez Bambu účet a v režime „len sledovanie“ sa tlačiarni neposiela nič okrem žiadosti o stav. */
  get readOnly() { return this.isCloud || !!this.cfg.readOnly; }

  connect() {
    if (this.client) this.disconnect();
    const target = mqttTarget(this.cfg, this.deps.getCloudCredentials ? this.deps.getCloudCredentials() : null);
    if (target.error) { this._setStatus('error', target.error); return; }
    const { serial } = this.cfg;
    this._setStatus('connecting');
    const options = Object.assign({
      clientId: 'filamentar_' + Math.random().toString(16).slice(2, 10),
      protocolVersion: 4,
      reconnectPeriod: target.cloud ? 20000 : 8000,
      connectTimeout: 15000,
      keepalive: target.cloud ? 60 : 30
    }, target.options);
    if (target.cloud) this.client = mqtt.connect(target.url, options);
    else {
      const pins = this.cfg.tlsPins || {};
      this.client = new mqtt.MqttClient(client => {
        const s = lan.connectPinned({
          host: target.host, port: target.port, pin: pins.mqtt,
          onPin: (fp, name) => { pins.mqtt = fp; this.emit('pin', 'mqtt', fp, name); }
        });
        // bežné chyby siete hlási knižnica sama, odmietnutie certifikátu alebo adresy treba odovzdať
        s.on('error', e => { if (['CERT_CHANGED', 'NOT_LAN', 'BAD_HOST'].includes(e.code)) client.emit('error', e); });
        return s;
      }, options);
    }
    const reportTopic = `device/${serial}/report`;
    this.client.on('connect', () => {
      this.client.subscribe(reportTopic, { qos: 0 }, err => {
        if (err) { this._setStatus('error', 'Odber stavu zlyhal: ' + err.message); return; }
        this._setStatus('connected');
        this.pushAll();
        if (!target.cloud) this.send({ info: { sequence_id: String(this.seq++), command: 'get_version' } });
      });
    });
    this.client.on('message', (topic, buf) => this._onMessage(buf));
    this.client.on('error', err => {
      const msg = String(err && err.message || err);
      let human = msg;
      const authFail = /Not authorized|Bad username|code 5|code 4|identifier rejected/i.test(msg);
      const refused = err && ['CERT_CHANGED', 'NOT_LAN', 'BAD_HOST'].includes(err.code); // iné zariadenie alebo adresa mimo siete – neskúšať znova
      if (authFail && target.cloud) human = 'Bambu cloud odmietol prihlásenie – prihlásenie mohlo vypršať. Prihlás sa znova v Tlačiarne → Bambu účet.';
      else if (authFail) human = 'Tlačiareň odmietla prístup – skontroluj prístupový kód a sériové číslo. Ak sú správne, zvoľ pripojenie cez Bambu účet.';
      else if (/ECONNREFUSED/.test(msg)) human = 'Tlačiareň odmietla priame spojenie (port 8883). Skontroluj IP adresu. Ak je správna, tvoj model alebo firmvér priame čítanie nepovoľuje – zvoľ v úprave tlačiarne pripojenie cez Bambu účet.';
      else if (/EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timeout/i.test(msg)) human = target.cloud ? 'Bambu cloud je nedostupný – skontroluj internet.' : 'Tlačiareň je nedostupná – skontroluj IP adresu a či je počítač v rovnakej sieti.';
      else if (/certificate|self.signed|CERT_/i.test(msg)) human = 'Zabezpečené spojenie s Bambu cloudom zlyhalo (certifikát).';
      this._setStatus('error', human);
      // pri odmietnutom prihlásení neskúšať donekonečna – cloud by mohol účet dočasne zablokovať
      if ((authFail || refused) && this.client) { try { this.client.end(true); } catch (e) { /* */ } }
    });
    this.client.on('close', () => { if (this.status === 'connected') this._setStatus('connecting', 'Spojenie sa prerušilo, pripájam znova…'); });
    this.client.on('offline', () => this._setStatus('offline', target.cloud ? 'Bambu cloud je nedostupný.' : 'Tlačiareň je offline.'));

    // P1 a A1 posielajú len zmeny – celý stav si vypýtame raz za čas (cez cloud zriedkavejšie)
    this._pushTimer = setInterval(() => this.pushAll(), (target.cloud ? 20 : 5) * 60 * 1000);
    if (!target.cloud) {
      this._watchdog = setInterval(() => {
        if (this.status === 'connected' && Date.now() - this.lastMessageAt > 90 * 1000) this.pushAll();
      }, 30 * 1000);
    }
  }

  disconnect() {
    clearInterval(this._pushTimer); clearInterval(this._watchdog); clearTimeout(this._amsTimer);
    if (this.client) { try { this.client.end(true); } catch (e) { /* */ } }
    this.client = null;
    this._setStatus('disconnected');
  }

  _setStatus(status, error) {
    this.status = status;
    this.error = error || '';
    this.emit('status', { status, error: this.error });
  }

  _onMessage(buf) {
    let msg;
    if (!buf || buf.length > MAX_MESSAGE) return;
    try { msg = parseMessage(buf.toString('utf8')); } catch (e) { return; }
    if (!isObj(msg)) return;
    this.lastMessageAt = Date.now();
    if (msg.print) {
      const cmd = msg.print.command;
      if (cmd && cmd !== 'push_status' && msg.print.result !== undefined && this._ours(msg.print.sequence_id)) {
        this.emit('commandResult', { command: cmd, result: msg.print.result, reason: msg.print.reason || msg.print.err_code || '' });
      }
      if (!cmd || cmd === 'push_status') {
        const full = mergeStatus(this.raw.print, msg.print);
        if (full) this.lastFullAt = Date.now();
        if (msg.print.ams) this._amsChanged(full);
        this.emit('update', summarize(this.raw), this.raw);
      }
    }
    // tlačiareň rozošle odpoveď všetkým pripojeným aplikáciám – hlásiť len odpovede na vlastné príkazy
    if (msg.system && msg.system.result !== undefined && this._ours(msg.system.sequence_id)) {
      this.emit('commandResult', { command: msg.system.command, result: msg.system.result, reason: msg.system.reason || '' });
    }
    if (msg.info && msg.info.command === 'get_version' && Array.isArray(msg.info.module)) {
      const ota = msg.info.module.find(m => m.name === 'ota');
      this.firmware = ota ? ota.sw_ver : '';
      this.emit('info', { firmware: this.firmware });
    }
  }

  send(payload) {
    if (!this.client || !this.client.connected) return false;
    if (this.readOnly && !STATUS_REQUEST(payload)) return false;
    const body = payload[Object.keys(payload)[0]] || {};
    if (body.sequence_id !== undefined) {
      const now = Date.now();
      this.sent.forEach((at, id) => { if (now - at > 60000) this.sent.delete(id); });
      this.sent.set(String(body.sequence_id), now);
    }
    this.client.publish(`device/${this.cfg.serial}/request`, JSON.stringify(payload), { qos: 1 });
    return true;
  }

  /** Je to odpoveď na náš príkaz? (podľa sequence_id; cudzie a bez čísla nie) */
  _ours(seq) {
    if (seq === undefined || seq === null) return false;
    const key = String(seq);
    if (!this.sent.has(key)) return false;
    this.sent.delete(key);
    return true;
  }

  pushAll() {
    const ok = this.send({ pushing: { sequence_id: String(this.seq++), command: 'pushall', version: 1, push_target: 1 } });
    if (ok) this.lastPushAllAt = Date.now();
    return ok;
  }

  /**
   * Po vložení alebo vybratí cievky (zmena obsadených alebo prečítaných slotov) si o pár sekúnd
   * vypýtame celý stav – aby sa prejavila nová farba aj vtedy, keď ju tlačiareň poslala len čiastočne.
   * Najviac raz za minútu, aby to tlačiareň nespomaľovalo.
   */
  _amsChanged(full) {
    const a = this.raw.print.ams || {};
    const key = [a.tray_exist_bits, a.tray_read_done_bits, a.tray_is_bbl_bits].join('|');
    if (key === this._amsKey) return;
    const first = !this._amsKey;
    this._amsKey = key;
    if (full || first || this._amsTimer) return;
    const wait = Math.max(4000, 60 * 1000 - (Date.now() - this.lastPushAllAt));
    this._amsTimer = setTimeout(() => { this._amsTimer = null; if (this.status === 'connected') this.pushAll(); }, wait);
  }

  /** Vypýta celý stav a počká, či tlačiareň odpovie (Obnoviť). */
  refresh(timeoutMs) {
    const before = this.lastFullAt;
    if (!this.pushAll()) return Promise.resolve({ ok: false, message: 'Tlačiareň nie je pripojená.' });
    return new Promise(resolve => {
      const started = Date.now();
      const check = () => {
        if (this.lastFullAt > before) return resolve({ ok: true, full: true });
        if (Date.now() - started >= (timeoutMs || 10000)) return resolve({ ok: true, full: false });
        setTimeout(check, 250);
      };
      check();
    });
  }

  command(name, arg) {
    // cez cloud smú iné aplikácie tlačiareň len sledovať
    if (this.readOnly && name !== 'refresh') return false;
    const seq = String(this.seq++);
    switch (name) {
      case 'pause': case 'resume': case 'stop':
        return this.send({ print: { sequence_id: seq, command: name, param: '' } });
      case 'light':
        return this.send({ system: { sequence_id: seq, command: 'ledctrl', led_node: 'chamber_light', led_mode: arg ? 'on' : 'off', led_on_time: 500, led_off_time: 500, loop_times: 1, interval_time: 1000 } });
      case 'speed':
        return this.send({ print: { sequence_id: seq, command: 'print_speed', param: String(arg) } });
      case 'refresh':
        return this.pushAll();
      default:
        return false;
    }
  }

  snapshot() {
    return { id: this.id, status: this.status, error: this.error, firmware: this.firmware || '', cloud: this.isCloud, readOnly: this.readOnly, state: summarize(this.raw), lastMessageAt: this.lastMessageAt, lastFullAt: this.lastFullAt };
  }
}

/** Krátky test pripojenia z formulára tlačiarne. */
function testConnection(cfg, timeoutMs, deps) {
  return new Promise(resolve => {
    const conn = new PrinterConnection(cfg, deps);
    let done = false;
    const finish = (ok, message, state) => {
      if (done) return; done = true;
      clearTimeout(t); conn.disconnect();
      resolve({ ok, message, state });
    };
    const t = setTimeout(() => {
      finish(conn.status === 'connected', conn.status === 'connected'
        ? (cfg.connection === 'cloud' ? 'Pripojené k Bambu cloudu, ale tlačiareň zatiaľ neposlala stav. Je zapnutá a online? Sedí sériové číslo?' : 'Pripojené, ale tlačiareň zatiaľ neposlala stav. Skontroluj sériové číslo.')
        : (conn.error || 'Tlačiareň neodpovedala do 12 sekúnd.'));
    }, timeoutMs || 12000);
    conn.on('status', s => { if (s.status === 'error') finish(false, s.error); });
    conn.on('update', st => finish(true, `Spojenie funguje. Tlačiareň hlási: ${STATE_LABELS[st.gcodeState] || st.gcodeState || 'pripravená'}.`, st));
    conn.connect();
  });
}

module.exports = { PrinterConnection, summarize, deepMerge, mergeStatus, testConnection, unpackTemp, hmsCode, mqttTarget };
