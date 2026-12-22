/*
 * Kamera tlačiarne.
 *  - A1, A1 mini, P1P, P1S: vlastný JPEG stream cez TLS na porte 6000
 *    (prihlasovací paket 80 B: veľkosť 0x40, typ 0x3000, „bblp“ a prístupový kód po 32 B;
 *     pred každým snímkom 16 B hlavička, prvé 4 B = dĺžka JPEG, little-endian).
 *  - X1, P2S, X2D, H2: RTSPS na porte 322 – prevod na snímky cez ffmpeg, ak je nainštalovaný.
 */
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const lan = require('./lan');

class JpegStream extends EventEmitter {
  constructor(ip, accessCode, pin) {
    super();
    this.ip = ip; this.accessCode = accessCode; this.pin = pin;
    this.stopped = false; this.socket = null; this.buf = Buffer.alloc(0); this.expect = 0;
  }

  static authPacket(accessCode) {
    const b = Buffer.alloc(80);
    b.writeUInt32LE(0x40, 0);
    b.writeUInt32LE(0x3000, 4);
    b.writeUInt32LE(0, 8);
    b.writeUInt32LE(0, 12);
    b.write('bblp', 16, 32, 'ascii');
    b.write(String(accessCode), 48, 32, 'ascii');
    return b;
  }

  start() {
    this.stopped = false;
    this.buf = Buffer.alloc(0); this.expect = 0;
    let s;
    try {
      s = lan.connectPinned({ host: this.ip, port: 6000, timeout: 15000, pin: this.pin, onPin: fp => { this.pin = fp; this.emit('pin', 'cam', fp); } }, sock => {
        sock.write(JpegStream.authPacket(this.accessCode));
        this.emit('status', 'connected');
      });
    } catch (e) { this.stopped = true; this.emit('error', e); return; }
    this.socket = s;
    s.on('data', chunk => this._onData(chunk));
    s.on('timeout', () => { this.emit('error', new Error('Kamera neodpovedá (port 6000).')); s.destroy(); });
    s.on('error', err => { if (err.code === 'CERT_CHANGED' || err.code === 'NOT_LAN') this.stopped = true; this.emit('error', err); });
    s.on('close', () => {
      this.emit('status', 'closed');
      if (!this.stopped) setTimeout(() => { if (!this.stopped) this.start(); }, 3000);
    });
  }

  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      if (!this.expect) {
        if (this.buf.length < 16) return;
        this.expect = this.buf.readUInt32LE(0);
        this.buf = this.buf.subarray(16);
        if (this.expect <= 0 || this.expect > 10 * 1024 * 1024) { this.expect = 0; this.buf = Buffer.alloc(0); return; }
      }
      if (this.buf.length < this.expect) return;
      const frame = this.buf.subarray(0, this.expect);
      this.buf = this.buf.subarray(this.expect);
      this.expect = 0;
      if (frame[0] === 0xFF && frame[1] === 0xD8) this.emit('frame', Buffer.from(frame));
    }
  }

  stop() {
    this.stopped = true;
    if (this.socket) this.socket.destroy();
    this.socket = null;
  }
}

function findFfmpeg(custom) {
  const candidates = [custom, '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg',
    'C:\\ffmpeg\\bin\\ffmpeg.exe', 'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe'].filter(Boolean);
  const names = process.platform === 'win32' ? ['ffmpeg.exe'] : ['ffmpeg'];
  // priečinky z PATH, len s plnou cestou – nikdy nie aktuálny priečinok
  String(process.env.PATH || '').split(path.delimiter).filter(d => path.isAbsolute(d)).forEach(d => names.forEach(n => candidates.push(path.join(d, n))));
  return candidates.find(isFfmpeg) || null;
}

/** Program, ktorý sa smie spustiť: existujúci súbor s menom ffmpeg na miestnom disku. */
function isFfmpeg(file) {
  try {
    if (!path.isAbsolute(file) || /^[\\/]{2}/.test(file) || !/^ffmpeg(\.exe)?$/i.test(path.basename(file))) return false;
    return fs.statSync(file).isFile();
  } catch (e) { return false; }
}

const redact = (text, code) => { let t = String(text).replace(/rtsps?:\/\/[^\s'"]*/gi, 'rtsps://…'); if (code) t = t.split(code).join('•••'); return t; };

class RtspStream extends EventEmitter {
  constructor(ip, accessCode, ffmpegPath, pin) {
    super();
    this.ip = ip; this.pin = pin; this.accessCode = String(accessCode || '');
    this.ffmpeg = findFfmpeg(ffmpegPath);
    this.proc = null; this.stopped = false; this.buf = Buffer.alloc(0);
  }

  start() {
    this.stopped = false;
    if (!this.ffmpeg) { this.stopped = true; this.emit('error', new Error('Na kameru X1/P2S/H2 treba ffmpeg. Nainštaluj ho a vyber ho v Nastaveniach.')); return; }
    lan.probe({ host: this.ip, port: 322, pin: this.pin, onPin: fp => { this.pin = fp; this.emit('pin', 'rtsp', fp); } })
      .then(() => { if (!this.stopped) this._run(); })
      .catch(e => { if (e.code === 'CERT_CHANGED' || e.code === 'NOT_LAN') this.stopped = true; this.emit('error', new Error(e.message + (e.code === 'CERT_CHANGED' ? '' : ' Je v tlačiarni zapnuté „LAN Mode Liveview“?'))); });
  }

  _run() {
    const h = lan.lanHost(this.ip).host;
    this.url = `rtsps://bblp:${encodeURIComponent(this.accessCode)}@${h.includes(':') ? '[' + h + ']' : h}:322/streaming/live/1`;
    const args = ['-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-i', this.url,
      '-an', '-vf', 'fps=4,scale=960:-2', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '6', 'pipe:1'];
    try { this.proc = spawn(this.ffmpeg, args, { windowsHide: true }); }
    catch (e) { this.emit('error', new Error('ffmpeg sa nepodarilo spustiť.')); return; }
    let errText = '';
    this.proc.on('error', () => this.emit('error', new Error('Na kameru X1/P2S/H2 treba ffmpeg. Nainštaluj ho a cestu zadaj v Nastaveniach.')));
    // prístupový kód sa nesmie dostať do hlásenia ani do denníka
    this.proc.stderr.on('data', d => { errText = redact(errText + d.toString(), this.accessCode).slice(-400); });
    this.proc.stdout.on('data', chunk => this._onData(chunk));
    this.proc.on('exit', code => {
      if (!this.stopped) {
        this.emit('error', new Error('Stream kamery skončil' + (errText ? ': ' + errText.trim().split('\n').pop() : '') + '. Je v tlačiarni zapnuté „LAN Mode Liveview“?'));
        setTimeout(() => { if (!this.stopped) this.start(); }, 5000);
      }
    });
    this.emit('status', 'connected');
  }

  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      const s = this.buf.indexOf(Buffer.from([0xFF, 0xD8]));
      if (s < 0) { this.buf = Buffer.alloc(0); return; }
      const e = this.buf.indexOf(Buffer.from([0xFF, 0xD9]), s + 2);
      if (e < 0) { if (s > 0) this.buf = this.buf.subarray(s); return; }
      this.emit('frame', Buffer.from(this.buf.subarray(s, e + 2)));
      this.buf = this.buf.subarray(e + 2);
    }
  }

  stop() {
    this.stopped = true;
    if (this.proc) { try { this.proc.kill(); } catch (e) { /* */ } }
    this.proc = null;
  }
}

function createCameraStream(printer, models, settings) {
  const prof = models.modelProfile(printer.model);
  const mode = printer.cameraMode && printer.cameraMode !== 'auto' ? printer.cameraMode : prof.camera;
  const pins = printer.tlsPins || {};
  if (mode === 'jpeg6000') return new JpegStream(printer.ip, printer.accessCode, pins.cam);
  if (mode === 'rtsps322') return new RtspStream(printer.ip, printer.accessCode, settings && settings.ffmpegPath, pins.rtsp);
  return null;
}

module.exports = { JpegStream, RtspStream, createCameraStream, findFfmpeg, isFfmpeg, redact };
