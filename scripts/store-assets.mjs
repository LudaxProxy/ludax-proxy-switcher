/**
 * Chrome Web Store images from the current UI screenshots (run `npx playwright test screenshots`
 * first): five 1280x800 screenshots with a caption, the 440x280 small promo tile and the
 * 1400x560 marquee. JPEG, so no alpha channel (the store refuses transparent images).
 *   node scripts/store-assets.mjs   ->  marketing/store/*.jpg (+ marketing/screenshots/match-your-ip-card.png for the site)
 */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('.');
const OUT = path.join(root, 'marketing/store');
mkdirSync(OUT, { recursive: true });

const img = (name) => `data:image/png;base64,${readFileSync(path.join(root, 'marketing/screenshots', name)).toString('base64')}`;
const flag = (cc) => `data:image/svg+xml;base64,${readFileSync(path.join(root, 'public/flags', `${cc}.svg`)).toString('base64')}`;
const logo = `data:image/png;base64,${readFileSync(path.join(root, 'src/assets/logo-256.png')).toString('base64')}`;
// Embedded: a page set with setContent() may not load file:// fonts.
const font = (pkg, file) => `data:font/woff2;base64,${readFileSync(path.join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64')}`;

const CSS = `
@font-face { font-family: Inter; font-weight: 400; src: url(${font('inter', 'inter-latin-400-normal.woff2')}); }
@font-face { font-family: Inter; font-weight: 600; src: url(${font('inter', 'inter-latin-600-normal.woff2')}); }
@font-face { font-family: 'Space Grotesk'; font-weight: 700; src: url(${font('space-grotesk', 'space-grotesk-latin-700-normal.woff2')}); }
* { box-sizing: border-box; margin: 0; }
body { width: var(--w); height: var(--h); overflow: hidden; font-family: Inter, sans-serif; color: #f2f2f7;
  background: radial-gradient(60% 70% at 85% 20%, rgba(124,58,237,.35), transparent 70%),
              radial-gradient(40% 60% at 10% 100%, rgba(34,211,238,.18), transparent 70%), #0b0d14; }
h1 { font: 700 var(--h1, 46px)/1.08 'Space Grotesk', sans-serif; letter-spacing: -0.02em; }
.grad { white-space: nowrap; }
.grad { background: linear-gradient(100deg,#8b5cf6,#60a5fa 55%,#22d3ee); -webkit-background-clip: text; background-clip: text; color: transparent; }
p { color: #c3c6d4; font-size: 20px; line-height: 1.5; }
.brand { display: flex; align-items: center; gap: 12px; font: 700 22px 'Space Grotesk', sans-serif; }
.brand img { width: 44px; height: 44px; }
.shot { border-radius: 14px; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 30px 80px -20px rgba(0,0,0,.7); display: block; }
.chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 22px; }
.chips span { padding: 7px 13px; border-radius: 99px; background: rgba(139,92,246,.16); color: #c4b5fd; font-weight: 600; font-size: 15px; }
`;

/** A 1280x800 screenshot: caption on the left, the popup on the right. */
const popupSlide = (title, accent, text, shot, chips) => `
<div style="display:grid;grid-template-columns:1fr 400px;gap:56px;align-items:center;height:800px;padding:0 80px">
  <div><div class="brand"><img src="${logo}">LudaxProxy Switcher</div>
    <h1 style="margin-top:34px">${title} <span class="grad">${accent}</span></h1>
    <p style="margin-top:20px;max-width:560px">${text}</p>
    <div class="chips">${chips.map((c) => `<span>${c}</span>`).join('')}</div></div>
  <img class="shot" src="${shot}" style="width:400px;height:720px;object-fit:cover;object-position:top">
</div>`;

/** A 1280x800 screenshot: caption on top, the options page below. */
const pageSlide = (title, accent, shot) => `
<div style="padding:44px 70px 0;height:800px;display:flex;flex-direction:column;gap:30px">
  <div style="display:flex;justify-content:space-between;align-items:center">
    <h1 style="--h1:40px">${title} <span class="grad">${accent}</span></h1>
    <div class="brand" style="font-size:18px"><img src="${logo}" style="width:34px;height:34px">LudaxProxy Switcher</div></div>
  <img class="shot" src="${shot}" style="width:1140px;height:auto;align-self:center;border-bottom-left-radius:0;border-bottom-right-radius:0">
</div>`;

/** A 1280x800 screenshot: what the computer really has vs what websites see behind a US IP. */
const matchSlide = () => {
  const rows = [
    ['Time zone', 'America/Sao_Paulo', 'America/New_York'],
    ['Language', 'pt-BR', 'en-US'],
    ['Accept-Language', 'pt-BR,pt;q=0.9', 'en-US,en;q=0.9'],
    ['Keyboard layout', 'Brazilian ABNT2', 'US QWERTY'],
    ['Location request', 'Real position', 'Denied, no prompt'],
  ];
  return `
<div style="display:grid;grid-template-columns:1fr 600px;gap:50px;align-items:center;height:800px;padding:0 70px 0 80px">
  <div><div class="brand"><img src="${logo}">LudaxProxy Switcher</div>
    <h1 style="margin-top:34px">Time zone, language,<br>keyboard: <span class="grad">match your IP</span></h1>
    <p style="margin-top:20px;max-width:520px">Websites compare them with your IP’s country. With a proxy, or a VPN on Direct, they see the ones of your IP, and location requests are blocked.</p>
    <div class="chips"><span>No new permission</span><span>Works with VPNs</span><span>At home nothing changes</span></div></div>
  <div id="card" style="border-radius:18px;border:1px solid rgba(255,255,255,.12);background:rgba(20,22,34,.92);box-shadow:0 30px 80px -20px rgba(0,0,0,.7);padding:26px 28px">
    <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;background:rgba(139,92,246,.14);font-weight:600;font-size:17px">
      <img src="${flag('US')}" style="width:28px;height:20px;border-radius:3px">Your IP: United States
      <span style="margin-left:auto;color:#a5f3c4;font-size:14px">● proxy or VPN</span></div>
    <div style="display:grid;grid-template-columns:150px 1fr 1fr;margin-top:18px;font-size:15px">
      <div></div>
      <div style="display:flex;align-items:center;gap:8px;color:#8b8fa3;font-weight:600;padding:0 0 10px">
        <img src="${flag('BR')}" style="width:20px;height:14px;border-radius:2px">Your computer</div>
      <div style="color:#c4b5fd;font-weight:600;padding:0 0 10px">Websites see</div>
      ${rows.map(([k, real, seen]) => `
      <div style="padding:15px 0;border-top:1px solid rgba(255,255,255,.08);color:#c3c6d4">${k}</div>
      <div style="padding:15px 10px 15px 0;border-top:1px solid rgba(255,255,255,.08);color:#8b8fa3;text-decoration:line-through;text-decoration-color:rgba(248,113,113,.7)">${real}</div>
      <div style="padding:15px 0;border-top:1px solid rgba(255,255,255,.08);font-weight:600;display:flex;gap:8px;align-items:center">
        <span style="color:#4ade80">✓</span>${seen}</div>`).join('')}
    </div></div>
</div>`;
};

const PAGES = [
  ['1-identity-check', 1280, 800, popupSlide('See what websites see,<br>', 'then fix it', 'Exit IP, country, connection type, WebRTC, time zone and TLS fingerprint, checked over a fresh connection every time.', img('popup-protected-dark.png'), ['WebRTC OK', 'Time zone OK', 'Proxy OK'])],
  ['2-switch-country', 1280, 800, popupSlide('Switch proxy or country<br>', 'in one click', 'One-click profiles for HTTP, HTTPS and SOCKS proxies. LudaxProxy users change country right from the popup.', img('popup-location-dark.png'), ['Any provider', 'Auto switch rules', 'No account'])],
  ['3-timezone-language', 1280, 800, matchSlide()],
  ['4-ludaxproxy-profile', 1280, 800, pageSlide('Pool, country, state, city:', 'set up in a minute', img('options-profiles-us-dark.png'))],
  ['5-proxy-tester', 1280, 800, pageSlide('Test proxy lists', 'without leaving your proxy', img('options-tester-dark.png'))],
  ['promo-small-440x280', 440, 280, `
<div style="height:280px;display:flex;flex-direction:column;justify-content:center;padding:0 30px;gap:14px">
  <img src="${logo}" style="width:58px;height:58px">
  <h1 style="--h1:30px">LudaxProxy <span class="grad">Switcher</span></h1>
  <p style="font-size:16px;line-height:1.35">Proxy switcher with a WebRTC, time zone and IP leak check</p></div>`],
  ['marquee-1400x560', 1400, 560, `
<div style="display:grid;grid-template-columns:1fr 330px;gap:60px;align-items:center;height:560px;padding:0 90px">
  <div><div class="brand"><img src="${logo}">LudaxProxy Switcher</div>
    <h1 style="margin-top:28px;--h1:54px">Free proxy switcher<br><span class="grad">with a built-in leak test</span></h1>
    <p style="margin-top:18px">Any HTTP, HTTPS or SOCKS proxy · WebRTC protection · time zone and language that match the proxy</p></div>
  <img class="shot" src="${img('popup-protected-dark.png')}" style="width:330px;height:500px;object-fit:cover;object-position:top"></div>`],
];

const browser = await chromium.launch({ channel: 'chromium' });
for (const [name, w, h, body] of PAGES) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<!doctype html><html><head><style>${CSS}</style></head><body style="--w:${w}px;--h:${h}px">${body}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 92 });
  await page.close();
  console.log(name, `${w}x${h}`);
}
// The comparison card alone, at 2x, for the extension page on ludaxproxy.com.
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><html><head><style>${CSS}</style></head><body style="--w:1280px;--h:800px">${matchSlide()}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.locator('#card').screenshot({ path: path.join(root, 'marketing/screenshots/match-your-ip-card.png') });
  console.log('match-your-ip-card (2x)');
}
await browser.close();
