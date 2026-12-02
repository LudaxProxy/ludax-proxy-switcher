// Builds src/data/tz-countries.json from the IANA time zone database (public domain):
// zone.tab (zone -> country) plus `backward` links (old names Chrome may still report).
// Run: npm run tz   (the generated file is committed; builds never need the network)
import { writeFileSync } from 'node:fs';

const BASE = 'https://data.iana.org/time-zones/tzdb/';

async function text(name) {
  const res = await fetch(BASE + name);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.text();
}

const zoneTab = await text('zone.tab');
const backward = await text('backward');

/** zone -> [country codes] */
const zones = {};
for (const line of zoneTab.split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [cc, , zone] = line.split('\t');
  if (!/^[A-Z]{2}$/.test(cc) || !/^[A-Za-z0-9_+\-/]+$/.test(zone)) continue;
  (zones[zone] ??= []).includes(cc) || zones[zone].push(cc);
}
const links = {};
for (const line of backward.split('\n')) {
  const m = line.match(/^Link\s+(\S+)\s+(\S+)/);
  if (!m) continue;
  const [, target, alias] = m;
  if (zones[target] && !zones[alias]) links[alias] = target;
}
const out = { source: 'IANA tzdb zone.tab + backward', zones, links };
writeFileSync(new URL('../src/data/tz-countries.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`zones: ${Object.keys(zones).length}, links: ${Object.keys(links).length}`);
