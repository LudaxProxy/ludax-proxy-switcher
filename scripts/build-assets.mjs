/**
 * Build-time assets (generated into public/, not committed):
 *  - public/flags/CC.svg: country flags (country-flag-icons, MIT) for every country the
 *    pools or the time zone table know;
 *  - public/spoof/geo.js: the one-line file that turns on the location block (spoof.js).
 *  - public/spoof/z/<zone>.js and public/spoof/l/<locale>.js: one-line files that hand the
 *    chosen time zone / language to the page script (spoof.js). Chrome's registered content
 *    scripts take files only, run in order before any page script, so the choice is made by
 *    picking which small file to register, and the page never waits for a message.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const flagsDir = path.join(path.dirname(require.resolve('country-flag-icons/package.json')), '3x2');
const tz = JSON.parse(readFileSync('src/data/tz-countries.json', 'utf8'));
const normal = JSON.parse(readFileSync('src/data/geo-normal.json', 'utf8'));
const premium = JSON.parse(readFileSync('src/data/geo-premium.json', 'utf8'));

const countries = new Set([...Object.keys(normal), ...Object.keys(premium), ...Object.values(tz.zones).flat()]);
rmSync('public/flags', { recursive: true, force: true });
mkdirSync('public/flags', { recursive: true });
let flags = 0;
for (const cc of countries) {
  const src = path.join(flagsDir, `${cc}.svg`);
  if (existsSync(src)) {
    copyFileSync(src, `public/flags/${cc}.svg`);
    flags++;
  }
}

export const zoneFile = (zone) => zone.replace(/\//g, '__');
rmSync('public/spoof', { recursive: true, force: true });
mkdirSync('public/spoof/z', { recursive: true });
mkdirSync('public/spoof/l', { recursive: true });
const set = (key, value) =>
  `Object.defineProperty(globalThis,${JSON.stringify(key)},{value:${JSON.stringify(value)},configurable:true,enumerable:false});\n`;
const zones = [...Object.keys(tz.zones), 'UTC'];
for (const zone of zones) writeFileSync(`public/spoof/z/${zoneFile(zone)}.js`, set('__lpsTz', zone));
const locales = new Set(['en-US', 'en-GB']);
for (const cc of countries) {
  try {
    const l = new Intl.Locale(`und-${cc}`).maximize();
    locales.add(`${l.language}-${cc}`);
  } catch {
    /* unknown region */
  }
}
for (const loc of locales) writeFileSync(`public/spoof/l/${loc}.js`, set('__lpsLang', loc));
writeFileSync('public/spoof/geo.js', set('__lpsGeo', true));
writeFileSync('src/data/spoof-index.json', JSON.stringify({ zones: zones.sort(), locales: [...locales].sort() }));
console.log(`flags ${flags}, zones ${zones.length}, locales ${locales.size}`);
