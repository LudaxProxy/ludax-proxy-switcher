/**
 * Builds src/data/geo-normal.json and src/data/geo-premium.json: the countries, states and
 * cities each LudaxProxy pool supports, from the public geo files of the LudaxProxy site
 * (read only; nothing there is changed). Run by hand when the pools change:
 *   LUDAX_REPO=../LudaxProxy node scripts/build-geo.mjs
 * Shape: { CC: { n: name, s: [[stateCode, name], ...], c: { stateCode: [[cityCode, name], ...] } } }
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const repo = path.resolve(process.env.LUDAX_REPO ?? '../LudaxProxy');
const read = (p) => JSON.parse(readFileSync(path.join(repo, p), 'utf8'));
const pairs = (list) => (list ?? []).map((x) => [x.code, x.name]);
const CODE = /^[a-z0-9_]{1,60}$/;
const clean = (list) => list.filter(([c, n]) => CODE.test(c) && typeof n === 'string').sort((a, b) => a[1].localeCompare(b[1]));

const states = read('Back-End/geo/countries_states.json');
const cities = read('Back-End/geo/cities.json');
const normal = {};
for (const [cc, v] of Object.entries(states)) {
  if (!/^[A-Z]{2}$/.test(cc)) continue;
  const c = {};
  for (const [s, list] of Object.entries(cities[cc] ?? {})) if (CODE.test(s)) c[s] = clean(pairs(list));
  normal[cc] = { n: v.name, s: clean(pairs(v.states)), c };
}

const premiumSrc = read('Front-End-Host/webapp/static/geo/premium_geo.json').countries;
const premium = {};
for (const [cc, v] of Object.entries(premiumSrc)) {
  if (!/^[A-Z]{2}$/.test(cc)) continue;
  const c = {};
  for (const [s, list] of Object.entries(v.cities ?? {})) if (CODE.test(s)) c[s] = clean(pairs(list));
  premium[cc] = { n: v.name, s: clean(pairs(v.states)), c };
}

writeFileSync('src/data/geo-normal.json', JSON.stringify(normal));
writeFileSync('src/data/geo-premium.json', JSON.stringify(premium));
console.log('normal', Object.keys(normal).length, 'premium', Object.keys(premium).length);
