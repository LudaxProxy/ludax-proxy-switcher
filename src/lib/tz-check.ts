/**
 * Compares the browser's time zone and languages with the country the exit IP is in.
 * v1 only warns and explains; it never changes what pages see.
 */
import data from '../data/tz-countries.json';

const ZONES = data.zones as Record<string, string[]>;
const LINKS = data.links as Record<string, string>;

/** Main languages per country (ISO 639-1), for the most common proxy locations. Unlisted = not judged. */
export const COUNTRY_LANGUAGES: Record<string, string[]> = {
  US: ['en', 'es'], GB: ['en'], CA: ['en', 'fr'], AU: ['en'], NZ: ['en'], IE: ['en', 'ga'],
  DE: ['de'], AT: ['de'], CH: ['de', 'fr', 'it'], FR: ['fr'], BE: ['nl', 'fr', 'de'], NL: ['nl'],
  LU: ['lb', 'fr', 'de'], ES: ['es', 'ca', 'gl', 'eu'], PT: ['pt'], IT: ['it'], GR: ['el'],
  SE: ['sv'], NO: ['no', 'nb', 'nn'], DK: ['da'], FI: ['fi', 'sv'], IS: ['is'], PL: ['pl'],
  CZ: ['cs'], SK: ['sk'], HU: ['hu'], RO: ['ro'], BG: ['bg'], HR: ['hr'], SI: ['sl'], RS: ['sr'],
  UA: ['uk', 'ru'], RU: ['ru'], BY: ['be', 'ru'], KZ: ['kk', 'ru'], LT: ['lt'], LV: ['lv'], EE: ['et'],
  TR: ['tr'], IL: ['he', 'ar'], AE: ['ar', 'en'], SA: ['ar'], EG: ['ar'], MA: ['ar', 'fr'], DZ: ['ar', 'fr'],
  TN: ['ar', 'fr'], IR: ['fa'], PK: ['ur', 'en'], IN: ['hi', 'en'], BD: ['bn'], LK: ['si', 'ta'],
  CN: ['zh'], HK: ['zh', 'en'], TW: ['zh'], JP: ['ja'], KR: ['ko'], VN: ['vi'], TH: ['th'],
  ID: ['id'], MY: ['ms', 'en'], SG: ['en', 'zh', 'ms'], PH: ['en', 'fil', 'tl'],
  BR: ['pt'], MX: ['es'], AR: ['es'], CL: ['es'], CO: ['es'], PE: ['es'], VE: ['es'], EC: ['es'],
  UY: ['es'], ZA: ['en', 'af', 'zu'], NG: ['en'], KE: ['en', 'sw'], GH: ['en'],
};

export type Match = 'ok' | 'mismatch' | 'unknown';
export type TzReport = {
  timeZone: string;
  zoneCountries: string[];
  timezone: Match;
  languages: string[];
  language: Match;
};

export function zoneCountries(zone: string): string[] {
  return ZONES[zone] ?? ZONES[LINKS[zone] ?? ''] ?? [];
}

/** Every IANA zone of a country (for "set your system time zone to…" hints). */
export function countryZones(cc: string): string[] {
  const code = cc.toUpperCase();
  return Object.keys(ZONES).filter((z) => ZONES[z]!.includes(code));
}

export function checkTz(
  countryCode: string | null,
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
  languages: readonly string[] = typeof navigator !== 'undefined' ? navigator.languages : [],
): TzReport {
  const cc = countryCode?.toUpperCase() ?? null;
  const zc = zoneCountries(timeZone);
  const tz: Match = !cc ? 'unknown' : zc.length === 0 ? 'mismatch' : zc.includes(cc) ? 'ok' : 'mismatch';
  let language: Match = 'unknown';
  const expected = cc ? COUNTRY_LANGUAGES[cc] : undefined;
  const first = languages[0]?.toLowerCase();
  if (cc && first) {
    const [lang, region] = first.split('-');
    if (region?.toUpperCase() === cc) language = 'ok';
    else if (expected) language = expected.includes(lang!) ? 'ok' : 'mismatch';
  }
  return { timeZone, zoneCountries: zc, timezone: tz, languages: [...languages], language };
}
