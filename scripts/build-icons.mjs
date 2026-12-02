// Builds the toolbar icons from the Ludax mark (assets/brand/ludax-mark.png, a copy of the
// brand file). Run: node scripts/build-icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const src = new URL('assets/brand/ludax-mark.png', root).pathname.replace(/^\/([A-Z]:)/, '$1');
mkdirSync(new URL('public/icon/', root), { recursive: true });

const trimmed = await sharp(src).trim().toBuffer();
const meta = await sharp(trimmed).metadata();
const side = Math.max(meta.width, meta.height);
const square = await sharp(trimmed)
  .extend({
    top: Math.floor((side - meta.height) / 2),
    bottom: Math.ceil((side - meta.height) / 2),
    left: Math.floor((side - meta.width) / 2),
    right: Math.ceil((side - meta.width) / 2),
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

for (const size of [16, 32, 48, 128]) {
  const pad = size < 48 ? 0 : Math.round(size * 0.06);
  const inner = await sharp(square).resize(size - 2 * pad, size - 2 * pad, { kernel: 'lanczos3' }).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: inner, left: pad, top: pad }])
    .png({ compressionLevel: 9 })
    .toFile(new URL(`public/icon/${size}.png`, root).pathname.replace(/^\/([A-Z]:)/, '$1'));
}
await sharp(square).resize(256, 256).png({ compressionLevel: 9 }).toFile(new URL('src/assets/logo-256.png', root).pathname.replace(/^\/([A-Z]:)/, '$1'));
console.log('icons written');
