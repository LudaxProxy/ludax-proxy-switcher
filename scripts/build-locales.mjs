// Writes public/_locales/<lang>/messages.json from src/i18n/en.ts (the source) and
// src/i18n/<lang>.json translations (missing keys fall back to English).
// Placeholders $1..$9 become Chrome's positional $1..$9 substitutions.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const enSource = readFileSync(new URL('src/i18n/en.ts', root), 'utf8');
const body = enSource.slice(enSource.indexOf('{', enSource.indexOf('export const en')), enSource.lastIndexOf('} as const'));
// The source is a plain object literal of 'string' values; evaluate it as JSON-ish safely.
const en = Function(`"use strict"; return (${body}})`)();

function toChrome(messages) {
  const out = {};
  for (const [key, message] of Object.entries(messages)) {
    if (typeof message !== 'string') continue;
    out[key] = { message };
  }
  return out;
}

const write = (lang, messages) => {
  const dir = new URL(`public/_locales/${lang}/`, root);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('messages.json', dir), JSON.stringify(toChrome(messages), null, 1) + '\n');
};

write('en', en);
let count = 1;
for (const file of readdirSync(new URL('src/i18n/', root))) {
  const m = file.match(/^([a-z]{2}(?:_[A-Z]{2})?)\.json$/);
  if (!m) continue;
  const tr = JSON.parse(readFileSync(new URL(`src/i18n/${file}`, root), 'utf8'));
  const unknown = Object.keys(tr).filter((k) => !(k in en));
  if (unknown.length) throw new Error(`${file}: unknown keys ${unknown.join(', ')}`);
  write(m[1], { ...en, ...tr });
  count++;
}
console.log(`locales written: ${count}`);
