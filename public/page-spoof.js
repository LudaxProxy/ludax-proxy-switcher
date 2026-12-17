/*
 * LudaxProxy Switcher: shows websites the time zone and language of your proxy's country,
 * and while a proxy is on answers their location requests with "denied".
 * Runs inside the page before any of the page's own scripts (registered only while the
 * feature is on). It changes what Date, Intl, navigator and its geolocation report; it reads
 * nothing from the page and sends nothing anywhere. With a language it also shows that
 * language's keyboard layout (navigator.keyboard.getLayoutMap). The chosen zone / language / location
 * block come from the one-line files registered just before this one (globalThis.__lpsTz /
 * __lpsLang / __lpsGeo), removed here at once.
 */
(() => {
  const g = globalThis;
  const TZ = typeof g.__lpsTz === 'string' ? g.__lpsTz : null;
  const LANG = typeof g.__lpsLang === 'string' ? g.__lpsLang : null;
  const GEO = g.__lpsGeo === true;
  try {
    delete g.__lpsTz;
    delete g.__lpsLang;
    delete g.__lpsGeo;
  } catch {
    /* ignore */
  }
  if (!TZ && !LANG && !GEO) return;

  /* ---- keep replaced functions looking native ---------------------------------------- */
  const fnToString = Function.prototype.toString;
  const native = new WeakMap();
  const toString = { toString() { return native.has(this) ? native.get(this) : fnToString.call(this); } }.toString;
  native.set(toString, fnToString.call(fnToString));
  Object.defineProperty(Function.prototype, 'toString', { value: toString, writable: true, configurable: true, enumerable: false });
  const disguise = (fake, real) => {
    native.set(fake, fnToString.call(real));
    try {
      Object.defineProperty(fake, 'name', { value: real.name, configurable: true });
      Object.defineProperty(fake, 'length', { value: real.length, configurable: true });
    } catch {
      /* ignore */
    }
    return fake;
  };
  /** Replaces obj[key] (a method) with make(original); the replacement looks native. */
  const method = (obj, key, make) => {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d || typeof d.value !== 'function') return;
    Object.defineProperty(obj, key, { ...d, value: disguise(make(d.value), d.value) });
  };
  const getter = (obj, key, get) => {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d || !d.get) return;
    Object.defineProperty(obj, key, { ...d, get: disguise(get, d.get) });
  };
  const wrapCtor = (holder, key, fix) => {
    const Real = holder[key];
    if (typeof Real !== 'function') return null;
    const Fake = new Proxy(Real, {
      construct: (target, args, newTarget) => Reflect.construct(target, fix(args), newTarget === Fake ? target : newTarget),
      apply: (target, self, args) => Reflect.apply(target, self, fix(args)),
    });
    native.set(Fake, fnToString.call(Real));
    Object.defineProperty(holder, key, { ...Object.getOwnPropertyDescriptor(holder, key), value: Fake });
    return Real;
  };

  /* ---- location ---------------------------------------------------------------------- */
  // The real position would give the user away behind the proxy: every request gets the
  // answer the browser gives when the user blocks location for the site, and the permission
  // reads "denied" to match. No prompt is shown. The message is the browser's own (measured in
  // Chrome and Firefox; mozInnerScreenX exists only in Firefox).
  if (GEO && g.Geolocation) {
    const E = g.GeolocationPositionError;
    const MESSAGE = typeof g.mozInnerScreenX === 'number' ? 'User denied geolocation prompt' : 'User denied Geolocation';
    // A real error has no own properties: code and message are getters on its prototype. The
    // errors made here answer through those same getters (real errors still get real values).
    const fakes = new WeakSet();
    const answers = { code: 1, message: MESSAGE };
    let viaGetters = !!E;
    for (const key of ['code', 'message']) {
      const d = E && Object.getOwnPropertyDescriptor(E.prototype, key);
      if (!d || !d.get) {
        viaGetters = false;
        continue;
      }
      const realGet = d.get;
      getter(E.prototype, key, Object.getOwnPropertyDescriptor({ get [key]() { return fakes.has(this) ? answers[key] : realGet.call(this); } }, key).get);
    }
    const denied = () => {
      const err = Object.create(E ? E.prototype : Object.prototype);
      if (viaGetters) fakes.add(err);
      else {
        Object.defineProperty(err, 'code', { value: 1, configurable: true });
        Object.defineProperty(err, 'message', { value: MESSAGE, configurable: true });
      }
      return err;
    };
    const fail = (error) => {
      if (typeof error === 'function') setTimeout(() => error(denied()), 0);
    };
    let watchId = 0;
    const G = g.Geolocation.prototype;
    // A missing success callback still throws the browser's own TypeError.
    method(G, 'getCurrentPosition', (real) => ({ getCurrentPosition(success, error, options) {
      if (typeof success !== 'function') return real.call(this, success, error, options);
      fail(error);
    } }).getCurrentPosition);
    method(G, 'watchPosition', (real) => ({ watchPosition(success, error, options) {
      if (typeof success !== 'function') return real.call(this, success, error, options);
      fail(error);
      return ++watchId;
    } }).watchPosition);
    method(G, 'clearWatch', (real) => ({ clearWatch(id) { if (!(id > 0 && id <= watchId)) real.call(this, id); } }).clearWatch);
    const Pm = g.Permissions && g.Permissions.prototype;
    if (Pm)
      method(Pm, 'query', (real) => ({ query(descriptor) {
        const answer = real.call(this, descriptor);
        if (!descriptor || typeof descriptor !== 'object' || descriptor.name !== 'geolocation') return answer;
        return answer.then((status) => {
          try {
            Object.defineProperty(status, 'state', { value: 'denied', configurable: true });
          } catch {
            /* ignore */
          }
          return status;
        });
      } }).query);
  }

  /* ---- language --------------------------------------------------------------------- */
  const base = LANG ? LANG.split('-')[0] : null;
  const languages = LANG ? Object.freeze(base === 'en' ? [LANG, 'en'] : [LANG, base, 'en-US', 'en']) : null;
  if (LANG) {
    const N = g.Navigator && g.Navigator.prototype;
    if (N) {
      getter(N, 'language', Object.getOwnPropertyDescriptor({ get language() { return LANG; } }, 'language').get);
      getter(N, 'languages', Object.getOwnPropertyDescriptor({ get languages() { return languages; } }, 'languages').get);
    }
  }

  /* ---- keyboard layout -------------------------------------------------------------- */
  // navigator.keyboard.getLayoutMap() tells pages which key each physical key types, so a
  // Brazilian or German keyboard would show behind a US language. Pages get the layout of
  // the chosen language. Chrome reports an ASCII-capable layout (US for Russian, Greek…), so
  // languages not listed here get the US one, as Chrome itself would show.
  const KLM = LANG && g.KeyboardLayoutMap && g.Keyboard && g.Keyboard.prototype.getLayoutMap ? g.KeyboardLayoutMap.prototype : null;
  if (KLM) {
    const US = {};
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c) => (US['Key' + c.toUpperCase()] = c));
    '0123456789'.split('').forEach((c) => (US['Digit' + c] = c));
    Object.assign(US, { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\' });
    const qwertz = { KeyY: 'z', KeyZ: 'y' };
    const azerty = {
      KeyQ: 'a', KeyA: 'q', KeyW: 'z', KeyZ: 'w', KeyM: ',', Semicolon: 'm', Digit1: '&', Digit2: 'é', Digit3: '"', Digit4: "'", Digit5: '(',
      Digit6: '-', Digit7: 'è', Digit8: '_', Digit9: 'ç', Digit0: 'à', Minus: ')', Equal: '=', BracketLeft: '^', BracketRight: '$', Backslash: '*',
      Quote: 'ù', Backquote: '²', Comma: ';', Period: ':', Slash: '!', IntlBackslash: '<',
    };
    const nordic = { Backquote: '§', Minus: '+', Equal: '´', BracketLeft: 'å', BracketRight: '¨', Backslash: "'", Semicolon: 'ö', Quote: 'ä', Slash: '-', IntlBackslash: '<' };
    const swiss = { ...qwertz, Backquote: '§', Minus: "'", Equal: '^', BracketRight: '¨', Backslash: '$', Slash: '-', IntlBackslash: '<' };
    const LAYOUTS = {
      'en-GB': { Backslash: '#' }, 'en-IE': { Backslash: '#' },
      de: { ...qwertz, Backquote: '^', Minus: 'ß', Equal: '´', BracketLeft: 'ü', BracketRight: '+', Backslash: '#', Semicolon: 'ö', Quote: 'ä', Slash: '-', IntlBackslash: '<' },
      'de-CH': { ...swiss, BracketLeft: 'ü', Semicolon: 'ö', Quote: 'ä' },
      'fr-CH': { ...swiss, BracketLeft: 'è', Semicolon: 'é', Quote: 'à' },
      'it-CH': { ...swiss, BracketLeft: 'è', Semicolon: 'é', Quote: 'à' },
      fr: azerty, 'fr-CA': {},
      es: { Backquote: 'º', Minus: "'", Equal: '¡', BracketLeft: '`', BracketRight: '+', Backslash: 'ç', Semicolon: 'ñ', Quote: '´', Slash: '-', IntlBackslash: '<' },
      it: { Backquote: '\\', Minus: "'", Equal: 'ì', BracketLeft: 'è', BracketRight: '+', Backslash: 'ù', Semicolon: 'ò', Quote: 'à', Slash: '-', IntlBackslash: '<' },
      pt: { Backquote: '\\', Minus: "'", Equal: '«', BracketLeft: '+', BracketRight: '´', Backslash: '~', Semicolon: 'ç', Quote: 'º', Slash: '-', IntlBackslash: '<' },
      'pt-BR': { Backquote: "'", BracketLeft: '´', BracketRight: '[', Backslash: ']', Semicolon: 'ç', Quote: '~', Slash: ';', IntlRo: '/' },
      sv: nordic, fi: nordic,
      nb: { ...nordic, Backquote: '|', Equal: '\\', Semicolon: 'ø', Quote: 'æ' }, no: { ...nordic, Backquote: '|', Equal: '\\', Semicolon: 'ø', Quote: 'æ' },
      da: { ...nordic, Backquote: '½', Semicolon: 'æ', Quote: 'ø' },
      tr: { Backquote: '"', Minus: '*', Equal: '-', BracketLeft: 'ğ', BracketRight: 'ü', Backslash: ',', KeyI: 'ı', Quote: 'i', Semicolon: 'ş', Comma: 'ö', Period: 'ç', Slash: '.', IntlBackslash: '<' },
    };
    const layout = new Map(Object.entries({ ...US, ...(LAYOUTS[LANG] || LAYOUTS[base] || {}) }));
    const ours = new WeakSet(); // the real maps handed out, now answering with `layout`
    method(g.Keyboard.prototype, 'getLayoutMap', (real) => ({ getLayoutMap() {
      return real.call(this).then((map) => { ours.add(map); return map; });
    } }).getLayoutMap);
    const pick = (map) => (ours.has(map) ? layout : null);
    for (const key of ['get', 'has'])
      method(KLM, key, (real) => ({ [key](code) { const l = pick(this); return l ? l[key](String(code)) : real.call(this, code); } })[key]);
    method(KLM, 'forEach', (real) => ({ forEach(cb, thisArg) {
      const l = pick(this);
      if (!l) return real.call(this, cb, thisArg);
      if (typeof cb !== 'function') return real.call(this, cb, thisArg);
      l.forEach((v, k) => cb.call(thisArg, v, k, this));
    } }).forEach);
    for (const key of ['entries', 'keys', 'values']) {
      const isIter = KLM[Symbol.iterator] === KLM[key];
      method(KLM, key, (real) => ({ [key]() { const l = pick(this); return l ? l[key]() : real.call(this); } })[key]);
      if (isIter) Object.defineProperty(KLM, Symbol.iterator, { ...Object.getOwnPropertyDescriptor(KLM, Symbol.iterator), value: KLM[key] });
    }
    const realSize = (Object.getOwnPropertyDescriptor(KLM, 'size') || {}).get;
    if (realSize) getter(KLM, 'size', Object.getOwnPropertyDescriptor({ get size() { const l = pick(this); return l ? l.size : realSize.call(this); } }, 'size').get);
  }
  const loc = (locales) => (locales === undefined && LANG ? LANG : locales);

  /* ---- time zone -------------------------------------------------------------------- */
  const RealDTF = Intl.DateTimeFormat;
  let zoneOk = false;
  if (TZ) {
    try {
      new RealDTF('en-US', { timeZone: TZ });
      zoneOk = true;
    } catch {
      zoneOk = false;
    }
  }

  // Every Intl constructor defaults to the chosen language; DateTimeFormat also to the zone.
  for (const key of ['NumberFormat', 'Collator', 'PluralRules', 'RelativeTimeFormat', 'ListFormat', 'Segmenter', 'DisplayNames']) {
    if (LANG) wrapCtor(Intl, key, (args) => [loc(args[0]), ...args.slice(1)]);
  }
  if (LANG || zoneOk)
    wrapCtor(Intl, 'DateTimeFormat', (args) => {
      const opts = args[1] === undefined ? {} : Object(args[1]);
      const fixed = zoneOk && opts.timeZone === undefined ? { ...opts, timeZone: TZ } : args[1];
      return [loc(args[0]), fixed, ...args.slice(2)];
    });
  if (LANG) {
    method(Number.prototype, 'toLocaleString', (real) => ({ toLocaleString(locales, options) { return real.call(this, loc(locales), options); } }).toLocaleString);
    method(String.prototype, 'localeCompare', (real) => ({ localeCompare(that, locales, options) { return real.call(this, that, loc(locales), options); } }).localeCompare);
    if (g.BigInt) method(BigInt.prototype, 'toLocaleString', (real) => ({ toLocaleString(locales, options) { return real.call(this, loc(locales), options); } }).toLocaleString);
  }

  const RealDate = Date;
  const P = RealDate.prototype;
  const time = (d) => P.getTime.call(d); // throws on non-dates, like the real methods
  const realOffset = P.getTimezoneOffset; // the browser's own, kept before it is replaced
  const withZone = (options) => (zoneOk && (options === undefined || Object(options).timeZone === undefined) ? { ...(options === undefined ? {} : Object(options)), timeZone: TZ } : options);
  for (const key of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])
    method(P, key, (real) => ({ [key](locales, options) { return real.call(this, loc(locales), withZone(options)); } })[key]);

  if (!zoneOk) return;

  const parts = new RealDTF('en-US', {
    timeZone: TZ, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const zoneName = new RealDTF('en-US', { timeZone: TZ, timeZoneName: 'long' });
  const cache = new Map();
  /** Minutes east of UTC in the chosen zone at instant t. */
  const offset = (t) => {
    if (!Number.isFinite(t)) return 0;
    const key = Math.floor(t / 900000);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const f = {};
    for (const p of parts.formatToParts(new RealDate(t))) f[p.type] = p.value;
    let year = Number(f.year);
    if (f.era === 'BC' || f.era === 'B') year = 1 - year;
    const d = new RealDate(0);
    P.setUTCFullYear.call(d, year, Number(f.month) - 1, Number(f.day));
    P.setUTCHours.call(d, Number(f.hour) % 24, Number(f.minute), Number(f.second), 0);
    const whole = t - (((t % 1000) + 1000) % 1000);
    const minutes = Math.round((time(d) - whole) / 60000);
    if (cache.size > 2000) cache.clear();
    cache.set(key, minutes);
    return minutes;
  };
  /** The instant whose wall-clock time in the zone is `wall` (wall clock written as UTC ms). */
  const fromWall = (wall) => {
    if (!Number.isFinite(wall)) return NaN;
    const first = wall - offset(wall) * 60000;
    return wall - offset(first) * 60000;
  };
  const wallDate = (t) => new RealDate(t + offset(t) * 60000);

  const UTC_GET = {
    getFullYear: 'getUTCFullYear', getMonth: 'getUTCMonth', getDate: 'getUTCDate', getDay: 'getUTCDay', getHours: 'getUTCHours',
    getMinutes: 'getUTCMinutes', getSeconds: 'getUTCSeconds', getMilliseconds: 'getUTCMilliseconds',
  };
  for (const [key, utc] of Object.entries(UTC_GET))
    method(P, key, () => ({ [key]() { const t = time(this); return Number.isNaN(t) ? NaN : P[utc].call(wallDate(t)); } })[key]);
  method(P, 'getYear', () => ({ getYear() { const t = time(this); return Number.isNaN(t) ? NaN : P.getUTCFullYear.call(wallDate(t)) - 1900; } }).getYear);
  method(P, 'getTimezoneOffset', () => ({ getTimezoneOffset() { const t = time(this); return Number.isNaN(t) ? NaN : -offset(t) || 0; } }).getTimezoneOffset);

  const UTC_SET = {
    setFullYear: 'setUTCFullYear', setMonth: 'setUTCMonth', setDate: 'setUTCDate', setHours: 'setUTCHours',
    setMinutes: 'setUTCMinutes', setSeconds: 'setUTCSeconds', setMilliseconds: 'setUTCMilliseconds',
  };
  for (const [key, utc] of Object.entries(UTC_SET))
    method(P, key, () => ({
      [key](...args) {
        const t = time(this);
        if (Number.isNaN(t) && key !== 'setFullYear') return NaN;
        const wall = Number.isNaN(t) ? new RealDate(0) : wallDate(t);
        P[utc].apply(wall, args);
        return P.setTime.call(this, fromWall(time(wall)));
      },
    })[key]);

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const yearText = (y) => (y < 0 ? '-' + pad(-y, 6) : pad(y, 4));
  const dateText = (t) => {
    const w = wallDate(t);
    return `${DAYS[P.getUTCDay.call(w)]} ${MONTHS[P.getUTCMonth.call(w)]} ${pad(P.getUTCDate.call(w))} ${yearText(P.getUTCFullYear.call(w))}`;
  };
  const timeText = (t) => {
    const w = wallDate(t);
    const off = offset(t);
    const sign = off < 0 ? '-' : '+';
    const name = zoneName.formatToParts(new RealDate(t)).find((p) => p.type === 'timeZoneName')?.value ?? TZ;
    return `${pad(P.getUTCHours.call(w))}:${pad(P.getUTCMinutes.call(w))}:${pad(P.getUTCSeconds.call(w))} GMT${sign}${pad(Math.floor(Math.abs(off) / 60))}${pad(Math.abs(off) % 60)} (${name})`;
  };
  method(P, 'toDateString', () => ({ toDateString() { const t = time(this); return Number.isNaN(t) ? 'Invalid Date' : dateText(t); } }).toDateString);
  method(P, 'toTimeString', () => ({ toTimeString() { const t = time(this); return Number.isNaN(t) ? 'Invalid Date' : timeText(t); } }).toTimeString);
  const dateToString = { toString() { const t = time(this); return Number.isNaN(t) ? 'Invalid Date' : `${dateText(t)} ${timeText(t)}`; } }.toString;
  method(P, 'toString', () => dateToString);

  // Strings without a zone, and dates built from parts, are read as wall-clock time in the zone.
  const realParse = RealDate.parse;
  const ZONED = /(z|[+-]\d\d(:?\d\d)?|\b(gmt|utc|ut)\b[^a-z]*)$/i;
  const DATE_ONLY = /^\s*[+-]?\d{4,6}(-\d\d){0,2}\s*$/;
  const parse = (s) => {
    const str = String(s);
    const t = realParse(str);
    if (Number.isNaN(t) || ZONED.test(str.trim()) || /\b(gmt|utc)\b/i.test(str) || DATE_ONLY.test(str)) return t;
    const realWall = t - realOffset.call(new RealDate(t)) * 60000;
    return fromWall(realWall);
  };
  const FakeDate = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      const nt = newTarget === FakeDate ? target : newTarget;
      if (args.length === 1 && typeof args[0] === 'string') return Reflect.construct(target, [parse(args[0])], nt);
      if (args.length >= 2) return Reflect.construct(target, [fromWall(RealDate.UTC(...args))], nt);
      return Reflect.construct(target, args, nt);
    },
    apply() {
      return dateToString.call(new RealDate());
    },
  });
  native.set(FakeDate, fnToString.call(RealDate));
  Object.defineProperty(RealDate, 'parse', { ...Object.getOwnPropertyDescriptor(RealDate, 'parse'), value: disguise({ parse(s) { return parse(s); } }.parse, realParse) });
  Object.defineProperty(P, 'constructor', { ...Object.getOwnPropertyDescriptor(P, 'constructor'), value: FakeDate });
  Object.defineProperty(g, 'Date', { ...Object.getOwnPropertyDescriptor(g, 'Date'), value: FakeDate });
})();
