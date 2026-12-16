import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { acceptLanguage, desiredSpoof, localeForCountry, zoneForCountry } from '../../src/lib/spoof';
import { filterOptions } from '../../src/ui/combo';

const settings = { tzMode: 'auto', tzManual: '', langMode: 'auto', langManual: '', geoBlock: true } as const;

describe('time zone / language choice', () => {
  it('picks the main zone, and the state’s zone in the US', () => {
    expect(zoneForCountry('de')).toBe('Europe/Berlin');
    expect(zoneForCountry('US')).toBe('America/New_York');
    expect(zoneForCountry('us', 'california')).toBe('America/Los_Angeles');
    expect(zoneForCountry('us', 'tx')).toBe('America/Chicago');
    expect(zoneForCountry('RU')).toBe('Europe/Moscow');
    expect(zoneForCountry(null)).toBeNull();
  });
  it('picks the country’s language', () => {
    expect(localeForCountry('de')).toBe('de-DE');
    expect(localeForCountry('BR')).toBe('pt-BR');
    expect(localeForCountry('US')).toBe('en-US');
  });
  it('auto follows the proxy only while one is on; manual always; off never', () => {
    expect(desiredSpoof(settings, true, 'DE')).toEqual({ tz: 'Europe/Berlin', lang: 'de-DE', geo: true });
    expect(desiredSpoof(settings, false, 'DE')).toEqual({ tz: null, lang: null, geo: false });
    expect(desiredSpoof({ ...settings, tzMode: 'manual', tzManual: 'Asia/Tokyo' }, false, null)).toEqual({ tz: 'Asia/Tokyo', lang: null, geo: false });
    expect(desiredSpoof({ ...settings, tzMode: 'manual', tzManual: 'Not/AZone' }, true, 'DE').tz).toBeNull();
    expect(desiredSpoof({ ...settings, langMode: 'off' }, true, 'DE')).toEqual({ tz: 'Europe/Berlin', lang: null, geo: true });
  });
  it('blocks location requests only while a proxy is on, and only when chosen', () => {
    expect(desiredSpoof({ ...settings, tzMode: 'off', langMode: 'off' }, true, null)).toEqual({ tz: null, lang: null, geo: true });
    expect(desiredSpoof({ ...settings, geoBlock: false }, true, 'DE').geo).toBe(false);
    expect(desiredSpoof(settings, false, null).geo).toBe(false);
  });

  it('on Direct / System follows the IP only when the computer is not in its country', () => {
    const brazil = { timeZone: 'America/Sao_Paulo', languages: ['pt-BR', 'pt'] };
    // At home: nothing changes.
    expect(desiredSpoof(settings, false, 'BR', undefined, brazil)).toEqual({ tz: null, lang: null, geo: false });
    // A VPN to the US: US time zone, English and the location block.
    expect(desiredSpoof(settings, false, 'US', undefined, brazil)).toEqual({ tz: 'America/New_York', lang: 'en-US', geo: true });
    // Away, but the real language fits the IP's country: the language stays.
    expect(desiredSpoof(settings, false, 'US', undefined, { timeZone: 'Europe/London', languages: ['en-GB', 'en'] })).toEqual({ tz: 'America/New_York', lang: null, geo: true });
    // At home with a language of elsewhere (a German living in the US): left alone.
    expect(desiredSpoof(settings, false, 'US', undefined, { timeZone: 'America/Chicago', languages: ['de-DE', 'de'] })).toEqual({ tz: null, lang: null, geo: false });
    // Off stays off (the location block is its own choice); no check result yet: nothing.
    expect(desiredSpoof({ ...settings, tzMode: 'off', langMode: 'off' }, false, 'US', undefined, brazil)).toEqual({ tz: null, lang: null, geo: true });
    expect(desiredSpoof({ ...settings, geoBlock: false }, false, 'US', undefined, brazil).geo).toBe(false);
    expect(desiredSpoof(settings, false, null, undefined, brazil)).toEqual({ tz: null, lang: null, geo: false });
  });
  it('builds the Accept-Language header', () => {
    expect(acceptLanguage('de-DE')).toBe('de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7');
    expect(acceptLanguage('en-GB')).toBe('en-GB,en;q=0.9');
  });
});

/** Runs public/page-spoof.js in a fresh JS realm, as Chrome runs it in a page. */
function realm(tz: string | null, lang: string | null) {
  const ctx = vm.createContext({ Navigator: class {} });
  vm.runInContext('globalThis.navigator = Object.create(Navigator.prototype); Object.defineProperty(Navigator.prototype, "language", { get() { return "xx"; }, configurable: true }); Object.defineProperty(Navigator.prototype, "languages", { get() { return ["xx"]; }, configurable: true });', ctx);
  if (tz) vm.runInContext(`Object.defineProperty(globalThis,'__lpsTz',{value:${JSON.stringify(tz)},configurable:true})`, ctx);
  if (lang) vm.runInContext(`Object.defineProperty(globalThis,'__lpsLang',{value:${JSON.stringify(lang)},configurable:true})`, ctx);
  vm.runInContext(readFileSync('public/page-spoof.js', 'utf8'), ctx);
  return (code: string) => vm.runInContext(code, ctx);
}

describe('page script', () => {
  const run = realm('Asia/Tokyo', 'ja-JP');
  it('reports the zone through Intl and Date', () => {
    expect(run('Intl.DateTimeFormat().resolvedOptions().timeZone')).toBe('Asia/Tokyo');
    expect(run('new Date(0).getHours()')).toBe(9);
    expect(run('new Date(0).getTimezoneOffset()')).toBe(-540);
    expect(run('String(new Date(0))')).toMatch(/^Thu Jan 01 1970 09:00:00 GMT\+0900 \(Japan Standard Time\)$/);
    expect(run('new Date(2026, 0, 1, 0, 0).toISOString()')).toBe('2025-12-31T15:00:00.000Z');
    expect(run('new Date("2026-01-01T00:00:00").toISOString()')).toBe('2025-12-31T15:00:00.000Z');
    expect(run('new Date("2026-01-01T00:00:00Z").toISOString()')).toBe('2026-01-01T00:00:00.000Z');
    expect(run('new Date("2026-01-01").toISOString()')).toBe('2026-01-01T00:00:00.000Z');
  });
  it('setters work in the zone', () => {
    expect(run('var d = new Date(0); d.setHours(0, 0, 0, 0); d.toISOString()')).toBe('1969-12-31T15:00:00.000Z');
  });
  it('handles summer time', () => {
    const ny = realm('America/New_York', null);
    expect(ny('new Date(Date.UTC(2026, 6, 1)).getTimezoneOffset()')).toBe(240);
    expect(ny('new Date(Date.UTC(2026, 0, 1)).getTimezoneOffset()')).toBe(300);
  });
  it('reports the language', () => {
    expect(run('navigator.language')).toBe('ja-JP');
    expect(run('navigator.languages.join()')).toBe('ja-JP,ja,en-US,en');
    expect(run('new Intl.NumberFormat().resolvedOptions().locale')).toBe('ja-JP');
  });
  it('replaced functions still look native and Date still works as before', () => {
    expect(run('Function.prototype.toString.call(Date)')).toContain('[native code]');
    expect(run('Date.prototype.getHours.toString()')).toContain('[native code]');
    expect(run('Date.prototype.getHours.name')).toBe('getHours');
    expect(run('new Date() instanceof Date')).toBe(true);
    expect(run('new Date().constructor === Date')).toBe(true);
    expect(run('typeof Date()')).toBe('string');
    expect(run('"__lpsTz" in globalThis || "__lpsLang" in globalThis')).toBe(false);
    expect(run('class X extends Date {}; new X(0) instanceof X')).toBe(true);
    expect(run('Math.abs(Date.now() - new Date().getTime()) < 1000')).toBe(true);
  });
  it('does nothing without a choice', () => {
    const plain = realm(null, null);
    expect(plain('Date.prototype.getHours.toString()')).toContain('[native code]');
    expect(plain('navigator.language')).toBe('xx');
  });
});

describe('picker search', () => {
  const opts = [
    { value: 'gb', label: 'United Kingdom' },
    { value: 'us', label: 'United States' },
    { value: 'au', label: 'Australia' },
    { value: 'ru', label: 'Russia' },
    { value: 'ci', label: 'Côte d’Ivoire' },
  ];
  it('“u” lists the countries starting with U first', () => {
    expect(filterOptions(opts, 'u').slice(0, 2).map((o) => o.value)).toEqual(['gb', 'us']);
  });
  it('matches codes, words and accents', () => {
    expect(filterOptions(opts, 'us')[0]!.value).toBe('us');
    expect(filterOptions(opts, 'states')[0]!.value).toBe('us');
    expect(filterOptions(opts, 'cote')[0]!.value).toBe('ci');
  });
  it('finds a network by ISP name, AS number or “AS” number', () => {
    const nets = [
      { value: '7922', label: 'Comcast Cable Communications', hint: 'AS7922' },
      { value: '701', label: 'Verizon Business', hint: 'AS701' },
    ];
    expect(filterOptions(nets, 'comcast')[0]!.value).toBe('7922');
    expect(filterOptions(nets, '701')[0]!.value).toBe('701');
    expect(filterOptions(nets, 'as7922')[0]!.value).toBe('7922');
    expect(filterOptions(nets, 'AS70').map((o) => o.value)).toEqual(['701']);
  });
});
