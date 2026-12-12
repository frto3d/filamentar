/*
 * Pripojenie k Bambu Lab tlačiarni v lokálnej sieti cez MQTT (TLS, port 8883).
 * Používateľ: bblp, heslo: prístupový kód (Access Code) z displeja tlačiarne.
 * Témy: device/<SÉRIOVÉ ČÍSLO>/report (stav) a device/<SÉRIOVÉ ČÍSLO>/request (príkazy).
 * Protokol podľa komunitnej dokumentácie OpenBambuAPI.
 */
const { EventEmitter } = require('events');
const mqtt = require('mqtt');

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

  const amsRoot = p.ams || {};
  const ams = (Array.isArray(amsRoot.ams) ? amsRoot.ams : []).map(u => ({
    id: String(u.id),
    humidity: u.humidity_raw !== undefined ? num(u.humidity_raw) : num(u.humidity),
    humidityIsLevel: u.humidity_raw === undefined,
    temp: num(u.temp),
    trays: (Array.isArray(u.tray) ? u.tray : []).map(t => ({
      id: String(t.id),
      empty: !t.tray_type,
      type: t.tray_type || '',
      sub: t.tray_sub_brands || '',
      color: normalizeTrayColor(t.tray_color),
      colors: Array.isArray(t.cols) ? t.cols.map(normalizeTrayColor).filter(Boolean) : [],
      remain: num(t.remain),
      uid: t.tray_uuid && !/^0+$/.test(t.tray_uuid) ? t.tray_uuid : (t.tag_uid && !/^0+$/.test(t.tag_uid) ? t.tag_uid : ''),
      weight: num(t.tray_weight),
      diameter: num(t.tray_diameter),
      tempMin: num(t.nozzle_temp_min), tempMax: num(t.nozzle_temp_max),
      profile: t.tray_info_idx || ''
    }))
  }));
  const vt = p.vt_tray ? {
    id: '254', empty: !p.vt_tray.tray_type, type: p.vt_tray.tray_type || '', sub: p.vt_tray.tray_sub_brands || '',
    color: normalizeTrayColor(p.vt_tray.tray_color), remain: num(p.vt_tray.remain), uid: '', weight: num(p.vt_tray.tray_weight)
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
    taskId: p.task_id || '',
    startTime: num(p.gcode_start_time),
    printError: num(p.print_error) || 0,
    hms: (Array.isArray(p.hms) ? p.hms : []).map(h => ({ code: hmsCode(h), attr: h.attr, raw: h.code })),
    wifi: p.wifi_signal || '',
    light: chamberLight ? chamberLight.mode : null,
    nozzleDiameter: p.nozzle_diameter || '',
    trayNow: amsRoot.tray_now !== undefined ? String(amsRoot.tray_now) : null,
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
  return {
    url: `mqtts://${ip}:${cfg.mqttPort || 8883}`, cloud: false,
    options: { username: 'bblp', password: accessCode, rejectUnauthorized: false } // tlačiareň má vlastný certifikát
  };
}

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
    this.seq = 1;
    this.client = null;
    this.lastMessageAt = 0;
    this._pushTimer = null;
    this._watchdog = null;
  }

  get id() { return this.cfg.id; }
  get isCloud() { return this.cfg.connection === 'cloud'; }

  connect() {
    if (this.client) this.disconnect();
    const target = mqttTarget(this.cfg, this.deps.getCloudCredentials ? this.deps.getCloudCredentials() : null);
    if (target.error) { this._setStatus('error', target.error); return; }
    const { serial } = this.cfg;
    this._setStatus('connecting');
    this.client = mqtt.connect(target.url, Object.assign({
      clientId: 'filamentar_' + Math.random().toString(16).slice(2, 10),
      protocolVersion: 4,
      reconnectPeriod: target.cloud ? 20000 : 8000,
      connectTimeout: 15000,
      keepalive: target.cloud ? 60 : 30
    }, target.options));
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
      if (authFail && target.cloud) human = 'Bambu cloud odmietol prihlásenie – prihlásenie mohlo vypršať. Prihlás sa znova v Tlačiarne → Bambu účet.';
      else if (authFail) human = 'Tlačiareň odmietla prístup – skontroluj prístupový kód a sériové číslo. Na novom firmvéri treba v tlačiarni zapnúť LAN Only Mode + Developer Mode, alebo zvoľ pripojenie cez Bambu účet.';
      else if (/ECONNREFUSED/.test(msg)) human = 'Tlačiareň odmietla priame spojenie (port 8883). Takto sa dá pripojiť len v režime LAN Only + Developer Mode. Ak ti funguje Bambu Studio cez cloud, zvoľ v úprave tlačiarne pripojenie cez Bambu účet.';
      else if (/EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timeout/i.test(msg)) human = target.cloud ? 'Bambu cloud je nedostupný – skontroluj internet.' : 'Tlačiareň je nedostupná – skontroluj IP adresu a či je počítač v rovnakej sieti.';
      else if (/certificate|self.signed|CERT_/i.test(msg)) human = 'Zabezpečené spojenie s Bambu cloudom zlyhalo (certifikát).';
      this._setStatus('error', human);
      // pri odmietnutom prihlásení neskúšať donekonečna – cloud by mohol účet dočasne zablokovať
      if (authFail && this.client) { try { this.client.end(true); } catch (e) { /* */ } }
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
    clearInterval(this._pushTimer); clearInterval(this._watchdog);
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
    try { msg = JSON.parse(buf.toString('utf8')); } catch (e) { return; }
    this.lastMessageAt = Date.now();
    if (msg.print) {
      const cmd = msg.print.command;
      if (cmd && cmd !== 'push_status' && msg.print.result !== undefined) {
        this.emit('commandResult', { command: cmd, result: msg.print.result, reason: msg.print.reason || msg.print.err_code || '' });
      }
      if (!cmd || cmd === 'push_status') {
        deepMerge(this.raw.print, msg.print);
        this.emit('update', summarize(this.raw), this.raw);
      }
    }
    if (msg.system && msg.system.result !== undefined) {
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
    this.client.publish(`device/${this.cfg.serial}/request`, JSON.stringify(payload), { qos: 1 });
    return true;
  }

  pushAll() {
    return this.send({ pushing: { sequence_id: String(this.seq++), command: 'pushall', version: 1, push_target: 1 } });
  }

  command(name, arg) {
    // cez cloud smú iné aplikácie tlačiareň len sledovať
    if (this.isCloud && name !== 'refresh') return false;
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
    return { id: this.id, status: this.status, error: this.error, firmware: this.firmware || '', cloud: this.isCloud, state: summarize(this.raw), lastMessageAt: this.lastMessageAt };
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
    conn.on('update', st => finish(true, `Spojenie funguje. Stav: ${st.gcodeState}.`, st));
    conn.connect();
  });
}

module.exports = { PrinterConnection, summarize, deepMerge, testConnection, unpackTemp, hmsCode, mqttTarget };
