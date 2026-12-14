/**
 * PebbleWatch: runs PebbleOS (its WebAssembly build) in a frame, and plays
 * the phone's part over its serial channels, so a page can show real watch
 * apps and watchfaces running.
 *
 *   const watch = new PebbleWatch(container, { location: [40.71, -74.01] });
 *   await watch.ready;
 *   await watch.install('faces/Solar.pbw');   // installs and launches it
 *   watch.press('select');
 *
 * What the phone side provides:
 * - Hardware, over the QEMU serial protocol: battery, Bluetooth, 12/24-hour
 *   time and steps. Buttons are the keys the native board reads (press());
 *   the mouse is a finger on touch platforms.
 * - The Pebble protocol, over the console's frames (see PebbleOS
 *   docs/subsystems/console.md and pp/transports.md): the time zone, the
 *   phone version, and AppMessage.
 * - PebbleKit JS: each .pbw's own JavaScript runs in the page with a Pebble
 *   object, so apps fetch their own data (XMLHttpRequest is the browser's).
 *   Location is the one configured, not the visitor's, unless
 *   useBrowserLocation() is called. Configuration pages are not supported.
 *
 * The firmware is ./firmware/<platform>/pebbleos.html, built by PebbleOS
 * (`pbl configure --board native/wasm`) and taken from its release assets.
 */

const ESC = 0x1b;
const CHANNEL_ACK = 'A';
const CHANNEL_PP = 'P';
const OP_DATA = 1;
const OP_OPEN = 2;
const OP_CLOSE = 3;

// QEMU serial protocol ids (pebble/debug/qemu/serial.h).
const QEMU = { bluetooth: 3, battery: 5, timeFormat: 9, health: 12, heartRate: 13 };
const BUTTONS = { back: 0, up: 1, select: 2, down: 3 };
// The keys the native board's SDL buttons answer to: [key, keyCode].
const KEYS = { back: ['Escape', 27], up: ['ArrowUp', 38], select: ['ArrowRight', 39], down: ['ArrowDown', 40] };

// Pebble protocol endpoints.
const EP = { time: 11, phoneVersion: 17, appMessage: 48, appRunState: 52 };

/* ---- Small binary helpers --------------------------------------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes, crc = 0) {
  crc = ~crc >>> 0;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return ~crc >>> 0;
}

const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};
const u16be = (v) => [(v >> 8) & 0xff, v & 0xff];
const u32be = (v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const u16le = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32le = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const utf8 = (s) => new TextEncoder().encode(s);

const uuidBytes = (uuid) => Uint8Array.from(uuid.replace(/-/g, '').match(/../g), (h) => parseInt(h, 16));
const uuidString = (b) => {
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/* ---- .pbw files (zip) -------------------------------------------------- */

/** Read a .pbw: its appinfo.json and PebbleKit JS, if any. */
export async function readPbw(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = bytes.length - 22;
  while (eocd >= 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Not a .pbw (zip) file');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    files.set(name, { method, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
    const data = bytes.subarray(start, start + f.size);
    if (f.method === 0) return data;
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  const text = async (name) => {
    const b = await read(name);
    return b && new TextDecoder().decode(b);
  };
  const info = JSON.parse(await text('appinfo.json'));
  const js = (await text('pebble-js-app.js')) ?? (await text('index.js'));
  return { info, js };
}

/* ---- The watch ----------------------------------------------------------- */

export class PebbleWatch extends EventTarget {
  /**
   * @param {Element} container  where the frame goes; it fills it
   * @param {object} options
   *   platform: 'emery' (default) | 'flint' | 'gabbro', a build in ./firmware
   *   firmware: URL of a pebbleos.html to use instead
   *   location: [latitude, longitude] reported to apps (default: Greenwich)
   *   battery: percent (default 82); steps: today's step count reported
   *   is24Hour: default from the browser's locale
   *   title: the frame's accessible name
 *   device: false to show the screen alone, without the watch's artwork
 *   skin: the artwork's colourway, e.g. 'pt2-br' (black and red, default),
 *         'pt2-bg', 'pt2-sb', 'pt2-sg'
   */
  constructor(container, options = {}) {
    super();
    this.options = options;
    this.location = options.location ?? [51.4779, -0.0015];
    this.apps = new Map(); // uuid -> { info, js, runtime }
    this.log = [];

    const platform = options.platform ?? 'emery';
    const src = new URL(options.firmware ?? `./firmware/${platform}/pebbleos.html`, import.meta.url);
    // ?embed keeps the keyboard and touchscreen live (?screen would block
    // them); the style below then shows the screen alone, filling the frame.
    src.search = 'embed&serial';
    this.frame = document.createElement('iframe');
    this.frame.className = 'gl-pebble__frame';
    this.frame.title = options.title ?? 'Watch screen';
    this.frame.src = src.href;
    this.frame.addEventListener('load', () => this.styleFrame());
    container.append(this.frame);

    this.buttons = 0;
    this.txSeq = 0;
    this.txQueue = [];
    this.txWaiting = null;
    this.rx = [];
    this.rxState = 0;
    this.ppBuffer = new Uint8Array(0);
    this.appMsgId = 0;
    this.appMsgPending = new Map();
    this.text = '';

    this.ready = new Promise((resolve) => (this.resolveReady = resolve));
    this.onMessage = (e) => this.receive(e);
    window.addEventListener('message', this.onMessage);
  }

  destroy() {
    window.removeEventListener('message', this.onMessage);
    clearTimeout(this.txTimer);
    for (const app of this.apps.values()) app.runtime?.stop();
    this.frame.remove();
  }

  /* -- Public ---------------------------------------------------------- */

  /** Install a .pbw (URL, bytes or Blob) and launch it. Resolves with its appinfo. */
  async install(pbw) {
    let bytes = pbw;
    if (typeof pbw === 'string' || pbw instanceof URL) {
      const res = await fetch(pbw);
      if (!res.ok) throw new Error(`${pbw}: ${res.status}`);
      bytes = new Uint8Array(await res.arrayBuffer());
    } else if (pbw instanceof Blob) bytes = new Uint8Array(await pbw.arrayBuffer());
    const { info, js } = await readPbw(bytes);
    const old = this.apps.get(info.uuid);
    old?.runtime?.stop();
    this.apps.set(info.uuid, { info, js, runtime: null });
    await this.ready;
    this.frame.contentWindow.postMessage({ pblInstall: bytes }, '*');
    return info;
  }

  /** Press and release a button: back, up, select or down. */
  press(button, ms = 120) {
    this.setButton(button, true);
    setTimeout(() => this.setButton(button, false), ms);
  }

  /** Hold (true) or release (false) a button. */
  setButton(button, down) {
    // The native board reads its buttons from the keyboard, so press the key
    // the firmware maps to the button, inside the frame.
    const key = KEYS[button];
    const win = this.frame.contentWindow;
    if (!key || !win?.KeyboardEvent) return;
    const bit = 1 << BUTTONS[button];
    if (Boolean(this.buttons & bit) === down) return;
    this.buttons = down ? this.buttons | bit : this.buttons & ~bit;
    win.dispatchEvent(
      new win.KeyboardEvent(down ? 'keydown' : 'keyup', { key: key[0], code: key[0], keyCode: key[1], which: key[1], bubbles: true })
    );
  }

  /** Report the browser's real location to apps (asks the visitor). */
  useBrowserLocation() {
    return new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition((pos) => {
        this.location = [pos.coords.latitude, pos.coords.longitude];
        resolve(this.location);
      }, reject)
    );
  }

  /** Send an AppMessage to a running app, as its phone side would. */
  sendAppMessage(uuid, dict, messageKeys = this.apps.get(uuid)?.info.messageKeys ?? {}) {
    const id = (this.appMsgId = (this.appMsgId + 1) & 0xff);
    const tuples = [];
    for (const [k, v] of Object.entries(dict)) {
      const key = /^\d+$/.test(k) ? Number(k) : messageKeys[k];
      if (key === undefined) continue;
      let type;
      let data;
      if (typeof v === 'string') {
        type = 1;
        data = concat(utf8(v), [0]);
      } else if (Array.isArray(v) || v instanceof Uint8Array) {
        type = 0;
        data = Uint8Array.from(v, (x) => x & 0xff);
      } else {
        type = 3;
        data = Uint8Array.from(u32le(Math.round(Number(v)) | 0));
      }
      tuples.push(concat(u32le(key), [type], u16le(data.length), data));
    }
    const payload = concat([0x01, id], uuidBytes(uuid), [tuples.length], ...tuples);
    this.pp(EP.appMessage, payload);
    return new Promise((resolve, reject) => {
      this.appMsgPending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.appMsgPending.delete(id)) reject(new Error('timeout'));
      }, 10000);
    });
  }

  /**
   * The frame is same-origin: hide the page's own controls and fill the frame
   * with the watch, its artwork and buttons (or with the screen alone, when
   * options.device is false).
   */
  styleFrame() {
    const doc = this.frame.contentDocument;
    if (!doc) return;
    const device = this.options.device !== false;
    const style = doc.createElement('style');
    style.textContent = `
      :root { color-scheme: light !important; }
      :root, :root body { height: 100% !important; margin: 0 !important; padding: 0 !important;
        background: ${device ? 'transparent' : '#000'} !important; overflow: hidden !important; }
      #bar, #log { display: none !important; }
      ${device
        ? `#watch { --px: calc(100vw / var(--fw)) !important; }`
        : `.frame, .btn { display: none !important; }
           #watch { --px: calc(100vw / var(--sw)) !important; --sx: 0 !important; --sy: 0 !important;
             width: 100vw !important; height: 100vh !important; }`}
      #shadow { filter: none !important; }`;
    doc.head.append(style);
    if (device && this.options.skin) this.frame.contentWindow.setSkin?.(this.options.skin, false);
  }

  /* -- Frame messages ------------------------------------------------------ */

  receive(e) {
    if (e.source !== this.frame.contentWindow) return;
    const d = e.data;
    if (d?.pblReady) this.boot();
    else if (d?.pblConsole instanceof Uint8Array) this.consoleBytes(d.pblConsole);
  }

  boot() {
    const opt = this.options;
    const is24 =
      opt.is24Hour ?? !new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
    this.qemu(QEMU.bluetooth, [1]);
    this.qemu(QEMU.battery, [opt.battery ?? 82, 0]);
    this.qemu(QEMU.timeFormat, [is24 ? 1 : 0]);
    this.qemu(QEMU.health, [0, ...u32be(opt.steps ?? 6240)]);
    this.frameSend(CHANNEL_PP, [OP_OPEN]);
    this.resolveReady();
  }

  /* -- QEMU serial protocol ------------------------------------------------ */

  qemu(protocol, payload) {
    const bytes = Uint8Array.from([0xfe, 0xed, ...u16be(protocol), ...u16be(payload.length), ...payload, 0xbe, 0xef]);
    this.frame.contentWindow?.postMessage({ pblSerial: bytes }, '*');
  }

  /* -- Console frames ------------------------------------------------------ */

  frameBytes(channel, seq, payload) {
    const ch = channel.charCodeAt(0);
    const body = Uint8Array.from([seq, ...payload]);
    const crc = crc32(body, crc32([ch]));
    const b64 = toB64(concat(body, u32le(crc)));
    return concat([ESC, 0x5f, ch], utf8(b64), [ESC, 0x5c]);
  }

  /** Queue a frame from the host; sent one at a time, repeated until acknowledged. */
  frameSend(channel, payload) {
    this.txQueue.push([channel, payload]);
    this.pump();
  }

  pump() {
    if (this.txWaiting || !this.txQueue.length) return;
    const [channel, payload] = this.txQueue.shift();
    this.txSeq = (this.txSeq % 255) + 1;
    this.txWaiting = { seq: this.txSeq, bytes: this.frameBytes(channel, this.txSeq, payload), tries: 0 };
    this.transmit();
  }

  transmit() {
    const w = this.txWaiting;
    if (!w) return;
    if (++w.tries > 30) {
      this.txWaiting = null;
      return this.pump();
    }
    this.frame.contentWindow?.postMessage({ pblConsole: w.bytes }, '*');
    clearTimeout(this.txTimer);
    this.txTimer = setTimeout(() => this.transmit(), 1000);
  }

  consoleBytes(bytes) {
    for (const c of bytes) {
      switch (this.rxState) {
        case 0: // text
          if (c === ESC) this.rxState = 1;
          else this.textByte(c);
          break;
        case 1: // after ESC
          if (c === 0x5f) {
            this.rx = [];
            this.rxState = 2;
          } else {
            this.rxState = 0;
            this.textByte(c);
          }
          break;
        case 2: // in a frame
          if (c === ESC) this.rxState = 3;
          else this.rx.push(c);
          break;
        case 3: // ESC inside a frame
          this.rxState = 0;
          if (c === 0x5c) this.frameReceived(this.rx);
          break;
      }
    }
  }

  textByte(c) {
    if (c === 10) {
      this.log.push(this.text);
      if (this.log.length > 500) this.log.shift();
      this.dispatchEvent(new CustomEvent('log', { detail: this.text }));
      this.text = '';
    } else if (c !== 13) this.text += String.fromCharCode(c);
  }

  frameReceived(chars) {
    if (chars.length < 2) return;
    const channel = String.fromCharCode(chars[0]);
    let raw;
    try {
      raw = fromB64(String.fromCharCode(...chars.slice(1)));
    } catch {
      return;
    }
    if (raw.length < 5) return;
    const body = raw.subarray(0, raw.length - 4);
    const crc = new DataView(raw.buffer, raw.byteOffset + raw.length - 4, 4).getUint32(0, true);
    if (crc32(body, crc32([channel.charCodeAt(0)])) !== crc) return;
    const seq = body[0];
    const payload = body.subarray(1);

    if (channel === CHANNEL_ACK) {
      if (this.txWaiting && payload[0] === this.txWaiting.seq) {
        clearTimeout(this.txTimer);
        this.txWaiting = null;
        this.pump();
      }
      return;
    }
    if (channel !== CHANNEL_PP) return;
    const op = payload[0];
    if (op === OP_DATA) {
      // Data frames from the watch are numbered; acknowledge each.
      this.frame.contentWindow?.postMessage({ pblConsole: this.frameBytes(CHANNEL_ACK, 0, [seq]) }, '*');
      if (seq !== this.lastRxSeq) {
        this.lastRxSeq = seq;
        this.ppBytes(payload.subarray(1));
      }
    } else if (op === OP_OPEN) {
      this.connected();
    } else if (op === OP_CLOSE) {
      this.lastRxSeq = undefined;
      this.ppBuffer = new Uint8Array(0);
      setTimeout(() => this.frameSend(CHANNEL_PP, [OP_OPEN]), 500);
    }
  }

  /* -- Pebble protocol ----------------------------------------------------- */

  pp(endpoint, payload) {
    const packet = concat(u16be(payload.length), u16be(endpoint), payload);
    for (let i = 0; i < packet.length; i += 500) this.frameSend(CHANNEL_PP, [OP_DATA, ...packet.subarray(i, i + 500)]);
  }

  connected() {
    // The time zone: the firmware's clock is the host's, in UTC.
    const now = new Date();
    const offset = -now.getTimezoneOffset();
    const name = utf8(Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC').subarray(0, 32);
    const o = offset & 0xffff;
    this.pp(EP.time, concat([0x03], u32be(Math.floor(now / 1000)), [(o >> 8) & 0xff, o & 0xff], [name.length], name));
    this.dispatchEvent(new Event('connected'));
  }

  ppBytes(bytes) {
    this.ppBuffer = concat(this.ppBuffer, bytes);
    while (this.ppBuffer.length >= 4) {
      const len = (this.ppBuffer[0] << 8) | this.ppBuffer[1];
      if (this.ppBuffer.length < 4 + len) break;
      const endpoint = (this.ppBuffer[2] << 8) | this.ppBuffer[3];
      const payload = this.ppBuffer.slice(4, 4 + len);
      this.ppBuffer = this.ppBuffer.slice(4 + len);
      this.packet(endpoint, payload);
    }
  }

  packet(endpoint, p) {
    if (endpoint === EP.phoneVersion && p[0] === 0x00) {
      // The phone's version: Android, protocol capabilities as a modern app.
      this.pp(
        EP.phoneVersion,
        Uint8Array.from([0x01, ...u32be(0xffffffff), ...u32be(0x80000000), ...u32be(2), 2, 4, 4, 0, ...u32le(0xff), 0, 0, 0, 0])
      );
    } else if (endpoint === EP.appRunState && p.length >= 17) {
      const uuid = uuidString(p.subarray(1, 17));
      if (p[0] === 0x01) this.appStarted(uuid);
      else if (p[0] === 0x02) this.appStopped(uuid);
    } else if (endpoint === EP.appMessage) {
      this.appMessage(p);
    }
  }

  appStarted(uuid) {
    this.current = uuid;
    const app = this.apps.get(uuid);
    this.dispatchEvent(new CustomEvent('appstart', { detail: { uuid, info: app?.info } }));
    if (!app?.js) return;
    app.runtime?.stop();
    app.runtime = new PebbleKitJS(this, app);
    app.runtime.start();
  }

  appStopped(uuid) {
    const app = this.apps.get(uuid);
    app?.runtime?.stop();
    if (app) app.runtime = null;
    this.dispatchEvent(new CustomEvent('appstop', { detail: { uuid } }));
  }

  appMessage(p) {
    const cmd = p[0];
    const id = p[1];
    if (cmd === 0xff || cmd === 0x7f) {
      const pending = this.appMsgPending.get(id);
      this.appMsgPending.delete(id);
      if (pending) cmd === 0xff ? pending.resolve() : pending.reject(new Error('nack'));
      return;
    }
    if (cmd !== 0x01) return;
    const uuid = uuidString(p.subarray(2, 18));
    const count = p[18];
    const dict = {};
    let i = 19;
    const dv = new DataView(p.buffer, p.byteOffset);
    for (let n = 0; n < count && i + 7 <= p.length; n++) {
      const key = dv.getUint32(i, true);
      const type = p[i + 4];
      const len = dv.getUint16(i + 5, true);
      const data = p.subarray(i + 7, i + 7 + len);
      let value;
      if (type === 1) value = new TextDecoder().decode(data).replace(/\0.*$/, '');
      else if (type === 0) value = [...data];
      else if (len === 1) value = type === 3 ? dv.getInt8(i + 7) : data[0];
      else if (len === 2) value = type === 3 ? dv.getInt16(i + 7, true) : dv.getUint16(i + 7, true);
      else value = type === 3 ? dv.getInt32(i + 7, true) : dv.getUint32(i + 7, true);
      dict[key] = value;
      i += 7 + len;
    }
    this.pp(EP.appMessage, Uint8Array.from([0xff, id])); // ack
    const app = this.apps.get(uuid);
    if (app?.runtime) app.runtime.message(dict);
    this.dispatchEvent(new CustomEvent('appmessage', { detail: { uuid, dict } }));
  }
}

/* ---- PebbleKit JS ------------------------------------------------------- */

/** One app's phone-side JavaScript, run in the page with a Pebble object. */
class PebbleKitJS {
  constructor(watch, app) {
    this.watch = watch;
    this.app = app;
    this.listeners = {};
    this.alive = false;
    this.keyNames = Object.fromEntries(Object.entries(app.info.messageKeys ?? app.info.appKeys ?? {}).map(([k, v]) => [v, k]));
  }

  start() {
    this.alive = true;
    const self = this;
    const { watch, app } = this;
    const prefix = `gl-pebble:${app.info.uuid}:`;

    const storage = {
      getItem: (k) => {
        try {
          return localStorage.getItem(prefix + k);
        } catch {
          return null;
        }
      },
      setItem: (k, v) => {
        try {
          localStorage.setItem(prefix + k, String(v));
        } catch {}
      },
      removeItem: (k) => {
        try {
          localStorage.removeItem(prefix + k);
        } catch {}
      },
      clear: () => {},
    };

    const position = () => ({
      coords: { latitude: watch.location[0], longitude: watch.location[1], accuracy: 5000 },
      timestamp: Date.now(),
    });
    const geolocation = {
      getCurrentPosition: (ok) => setTimeout(() => self.alive && ok(position()), 50),
      watchPosition: (ok) => {
        setTimeout(() => self.alive && ok(position()), 50);
        return 1;
      },
      clearWatch: () => {},
    };
    const nav = { geolocation, language: navigator.language, userAgent: navigator.userAgent, onLine: true };

    const guard = (fn) => (...args) => self.alive && fn?.(...args);
    const Pebble = {
      addEventListener: (type, fn) => (self.listeners[type] ??= []).push(fn),
      on: (type, fn) => Pebble.addEventListener(type, fn),
      removeEventListener: (type, fn) => {
        self.listeners[type] = (self.listeners[type] ?? []).filter((f) => f !== fn);
      },
      sendAppMessage(dict, ack, nack) {
        watch
          .sendAppMessage(app.info.uuid, dict)
          .then(() => guard(ack)({ data: { transactionId: 0 } }))
          .catch((err) => guard(nack)({ data: { transactionId: 0 }, error: { message: err.message } }));
        return 0;
      },
      getAccountToken: () => 'glacier-demo-account',
      getWatchToken: () => 'glacier-demo-watch',
      getActiveWatchInfo: () => ({ platform: watch.options.platform ?? 'emery', model: 'pebble_time_2', language: navigator.language, firmware: { major: 4, minor: 48, patch: 2, suffix: '' } }),
      openURL: () => {},
      showSimpleNotificationOnPebble: () => {},
      getTimelineToken: (ok, fail) => guard(fail)?.('not supported'),
      timelineSubscribe: (t, ok, fail) => guard(fail)?.('not supported'),
      timelineUnsubscribe: (t, ok, fail) => guard(fail)?.('not supported'),
      appGlanceReload: () => {},
      platform: 'pebblejs',
    };
    const con = {
      log: (...a) => watch.dispatchEvent(new CustomEvent('jslog', { detail: a.join(' ') })),
    };
    con.info = con.warn = con.error = con.debug = con.log;

    const timers = (this.timers = new Set());
    const setTimeout_ = (fn, ms, ...a) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (self.alive) fn(...a);
      }, ms);
      timers.add(id);
      return id;
    };
    const setInterval_ = (fn, ms, ...a) => {
      const id = setInterval(() => self.alive && fn(...a), ms);
      timers.add(id);
      return id;
    };
    const clear = (id) => {
      clearTimeout(id);
      clearInterval(id);
      timers.delete(id);
    };

    try {
      // The app's own code, with the phone's objects in its scope.
      const run = new Function(
        'Pebble', 'localStorage', 'navigator', 'console', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
        `${app.js}\n//# sourceURL=pkjs-${app.info.shortName ?? app.info.uuid}.js`
      );
      run(Pebble, storage, nav, con, setTimeout_, setInterval_, clear, clear);
    } catch (err) {
      con.log(`PebbleKit JS failed: ${err}`);
      return;
    }
    this.fire('ready', { type: 'ready' });
  }

  stop() {
    this.alive = false;
    for (const id of this.timers ?? []) {
      clearTimeout(id);
      clearInterval(id);
    }
  }

  fire(type, event) {
    for (const fn of this.listeners[type] ?? []) {
      try {
        fn(event);
      } catch (err) {
        this.watch.dispatchEvent(new CustomEvent('jslog', { detail: `${type}: ${err}` }));
      }
    }
  }

  message(dict) {
    const payload = {};
    for (const [k, v] of Object.entries(dict)) {
      payload[k] = v;
      if (this.keyNames[k]) payload[this.keyNames[k]] = v;
    }
    this.fire('appmessage', { type: 'appmessage', payload });
  }
}
