/**
 * Shows websites the time zone and language of the exit IP's country (or the user's fixed
 * choice), and while a proxy is on answers their location requests with "denied" (the
 * real position would give the user away). Two parts, both only while a feature applies:
 *  - public/page-spoof.js, registered as a page script (MAIN world, document_start, all
 *    frames), after one-line files that carry the chosen zone, language and location block;
 *  - a header rule that sends the matching Accept-Language.
 * Nothing is read from pages and nothing is sent anywhere.
 */
import index from '../data/spoof-index.json';
import { checkTz, countryZones } from './tz-check';
import type { Settings } from './model';

export const SCRIPT_ID = 'lps-spoof';
const RULE_ID = 1;

/** Every request type the browser knows (Firefox has no enum objects and fewer types). */
function allResourceTypes(): chrome.declarativeNetRequest.ResourceType[] {
  const fromEnum = chrome.declarativeNetRequest.ResourceType;
  if (fromEnum) return Object.values(fromEnum);
  return ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other'] as chrome.declarativeNetRequest.ResourceType[];
}

export type Spoof = { tz: string | null; lang: string | null; geo: boolean };

/** The main zone of countries that span several (the IANA table lists them in no useful order). */
const MAIN_ZONE: Record<string, string> = {
  US: 'America/New_York', CA: 'America/Toronto', MX: 'America/Mexico_City', BR: 'America/Sao_Paulo', AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago', EC: 'America/Guayaquil', RU: 'Europe/Moscow', UA: 'Europe/Kyiv', KZ: 'Asia/Almaty', AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland', ID: 'Asia/Jakarta', MY: 'Asia/Kuala_Lumpur', CN: 'Asia/Shanghai', MN: 'Asia/Ulaanbaatar', DE: 'Europe/Berlin',
  ES: 'Europe/Madrid', PT: 'Europe/Lisbon', CD: 'Africa/Kinshasa', UZ: 'Asia/Tashkent', GL: 'America/Nuuk', PF: 'Pacific/Tahiti',
  KI: 'Pacific/Tarawa', FM: 'Pacific/Pohnpei', PG: 'Pacific/Port_Moresby', CY: 'Asia/Nicosia',
};

/** US states (both pools' codes) by zone; others default to New York. */
const US_ZONES: [string, string[]][] = [
  ['America/Los_Angeles', ['ca', 'california', 'wa', 'washington', 'or', 'oregon', 'nv', 'nevada']],
  ['America/Denver', ['co', 'colorado', 'ut', 'utah', 'nm', 'newmexico', 'mt', 'montana', 'wy', 'wyoming', 'id', 'idaho']],
  ['America/Phoenix', ['az', 'arizona']],
  ['America/Chicago', ['tx', 'texas', 'il', 'illinois', 'mn', 'minnesota', 'wi', 'wisconsin', 'ia', 'iowa', 'mo', 'missouri', 'ar', 'arkansas',
    'la', 'louisiana', 'ms', 'mississippi', 'al', 'alabama', 'ok', 'oklahoma', 'ks', 'kansas', 'ne', 'nebraska', 'sd', 'southdakota', 'nd', 'northdakota', 'tn', 'tennessee']],
  ['America/Anchorage', ['ak', 'alaska']],
  ['Pacific/Honolulu', ['hi', 'hawaii']],
];

const ZONES = new Set(index.zones);
const LOCALES = new Set(index.locales);

export function zoneForCountry(cc: string | null | undefined, state?: string): string | null {
  if (!cc) return null;
  const C = cc.toUpperCase();
  if (C === 'US' && state) {
    const s = state.toLowerCase();
    for (const [zone, states] of US_ZONES) if (states.includes(s)) return zone;
  }
  const main = MAIN_ZONE[C];
  if (main && ZONES.has(main)) return main;
  return countryZones(C).find((z) => ZONES.has(z)) ?? null;
}

export function localeForCountry(cc: string | null | undefined): string | null {
  if (!cc) return null;
  try {
    const loc = `${new Intl.Locale(`und-${cc.toUpperCase()}`).maximize().language}-${cc.toUpperCase()}`;
    return LOCALES.has(loc) ? loc : null;
  } catch {
    return null;
  }
}

export const allZones = (): string[] => index.zones;
export const allLocales = (): string[] => index.locales;

/** The browser's own time zone and languages (what pages see without the extension). */
export type RealLocale = { timeZone: string; languages: readonly string[] };

/**
 * What websites should see. Auto follows the country of the exit IP: always while a proxy is
 * on; on Direct / System only when the computer's own time zone is not in that country (an
 * OS-level VPN or system proxy is in between), and then the language only if the real one does
 * not fit that country. At home nothing changes. A manual choice applies always; off leaves the
 * real values. The location block applies whenever the time zone would follow the IP.
 */
export function desiredSpoof(
  settings: Pick<Settings, 'tzMode' | 'tzManual' | 'langMode' | 'langManual' | 'geoBlock'>,
  proxyOn: boolean,
  country: string | null,
  state?: string,
  real?: RealLocale,
): Spoof {
  const report = !proxyOn && country && real ? checkTz(country, real.timeZone, real.languages) : null;
  const away = !!report && report.timezone === 'mismatch';
  const followTz = proxyOn || away;
  const followLang = proxyOn || (away && report!.language !== 'ok');
  const tz =
    settings.tzMode === 'manual' ? (ZONES.has(settings.tzManual) ? settings.tzManual : null) : settings.tzMode === 'auto' && followTz ? zoneForCountry(country, state) : null;
  const lang =
    settings.langMode === 'manual' ? (LOCALES.has(settings.langManual) ? settings.langManual : null) : settings.langMode === 'auto' && followLang ? localeForCountry(country) : null;
  return { tz, lang, geo: settings.geoBlock && followTz };
}

export function acceptLanguage(lang: string): string {
  const base = lang.split('-')[0]!;
  return base === 'en' ? `${lang},en;q=0.9` : `${lang},${base};q=0.9,en-US;q=0.8,en;q=0.7`;
}

const zoneFile = (zone: string) => zone.replace(/\//g, '__');

/** Applies `want` to Chrome (page script + header rule). Returns what is now in force. */
export async function applySpoof(want: Spoof): Promise<Spoof> {
  const js: string[] = [];
  if (want.tz) js.push(`spoof/z/${zoneFile(want.tz)}.js`);
  if (want.lang) js.push(`spoof/l/${want.lang}.js`);
  if (want.geo) js.push('spoof/geo.js');
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
    const same = existing[0] && JSON.stringify(existing[0].js) === JSON.stringify([...js, 'page-spoof.js']);
    if (!same) {
      if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
      if (js.length)
        await chrome.scripting.registerContentScripts([
          {
            id: SCRIPT_ID,
            js: [...js, 'page-spoof.js'],
            matches: ['<all_urls>'],
            runAt: 'document_start',
            allFrames: true,
            matchOriginAsFallback: true,
            world: 'MAIN',
            persistAcrossSessions: true,
          },
        ]);
    }
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [RULE_ID],
      addRules: want.lang
        ? [
            {
              id: RULE_ID,
              priority: 1,
              action: {
                type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
                requestHeaders: [{ header: 'accept-language', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: acceptLanguage(want.lang) }],
              },
              // Every request type: without a list, Chrome leaves out page loads (main_frame).
              condition: { resourceTypes: allResourceTypes() },
            },
          ]
        : [],
    });
    return want;
  } catch {
    return { tz: null, lang: null, geo: false };
  }
}
