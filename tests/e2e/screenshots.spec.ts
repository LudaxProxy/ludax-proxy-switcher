/**
 * Renders the real extension UI against local mocks and saves screenshots to
 * marketing/screenshots/ (store listing + README). Run: npx playwright test screenshots
 */
import { test, chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startProxy, startWhoami } from '../fixtures/servers';

const EXT = path.resolve('.output/chrome-mv3');
const OUT = path.resolve('marketing/screenshots');

test('screenshots', async () => {
  test.setTimeout(120_000);
  mkdirSync(OUT, { recursive: true });
  const whoami = await startWhoami({
    US: { ip: '172.58.21.140', country: 'United States', cc: 'US', type: 'residential', org: 'Example Broadband' },
    DE: { ip: '85.214.132.117', country: 'Germany', cc: 'DE', type: 'datacenter', org: 'Example Hosting' },
  });
  const us = await startProxy('US', whoami.port, null);
  const de = await startProxy('DE', whoami.port, null);
  const context: BrowserContext = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'lps-shots-')), {
    channel: 'chromium',
    headless: true,
    deviceScaleFactor: 2,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--ignore-certificate-errors',
      `--host-resolver-rules=MAP api.ludaxproxy.com:443 127.0.0.1:${whoami.port}, MAP stun.cloudflare.com 127.0.0.1, MAP cloudflare.com 127.0.0.1:9, MAP api.ipify.org 127.0.0.1:9`,
    ],
  });
  // WebRTC would show this machine's real address: every page gets a stand-in that offers one
  // fixed example address instead, so screenshots never contain a real IP.
  await context.addInitScript(() => {
    class FakePeer {
      onicecandidate: ((e: { candidate: { candidate: string } | null }) => void) | null = null;
      onicegatheringstatechange: (() => void) | null = null;
      iceGatheringState = 'new';
      localDescription = { sdp: '' };
      createDataChannel() {
        return {};
      }
      async createOffer() {
        return { type: 'offer', sdp: '' };
      }
      async setLocalDescription() {
        setTimeout(() => {
          this.onicecandidate?.({ candidate: { candidate: 'candidate:1 1 udp 1677729535 81.2.69.160 54321 typ srflx raddr 0.0.0.0 rport 0' } });
          this.iceGatheringState = 'complete';
          this.onicecandidate?.({ candidate: null });
        }, 300);
      }
      close() {}
    }
    (globalThis as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePeer;
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const page: Page = await context.newPage();
  await page.goto(`chrome-extension://${id}/options.html`);
  const p = (pid: string, name: string, port: number, color: string, extra = {}) => ({
    id: pid, kind: 'server', name, color, scheme: 'http', host: '127.0.0.1', port, bypass: ['127.0.0.1', 'localhost', '<local>'], ...extra,
  });
  await page.evaluate(
    (v) => chrome.storage.local.set(v),
    {
      profiles: [
        p('us', 'LudaxProxy · Normal pool · United States', us.port, '#8b5cf6', {
          ludax: { product: 'residential', country: 'us', state: 'ny', city: 'newyork', sticky: true, minutes: 30, session: 'a1b2c3d4' },
        }),
        p('de', 'Office proxy · Frankfurt', de.port, '#22d3ee'),
        {
          id: 'auto', kind: 'switch', name: 'Auto switch', color: '#7ee89a', fallback: 'direct',
          rules: [
            { id: 'r1', type: 'wildcard', pattern: '*.shop.example', target: 'us', enabled: true },
            { id: 'r2', type: 'wildcard', pattern: 'intranet.example', target: 'de', enabled: true },
          ],
        },
      ],
      secrets: { us: { username: 'resi-lx_demo', password: 'x', baseUser: 'lx_demo12345', basePassword: 'demopassword' } },
    },
  );
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'setMode', mode: 'us' }));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'check' }));

  for (const theme of ['dark', 'light'] as const) {
    // The popup shots show the manual Protect flow, so automatic protection is off for them.
    await page.evaluate((t) => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...(settings ?? {}), theme: t, webrtcAuto: false } })), theme);
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 360, height: 600 });
    await popup.goto(`chrome-extension://${id}/popup.html`);
    await popup.getByText('172.58.21.140', { exact: true }).waitFor();
    await popup.waitForTimeout(5500); // WebRTC check
    await popup.screenshot({ path: `${OUT}/popup-${theme}.png`, fullPage: true });
    await popup.getByRole('button', { name: /^Location:/ }).click();
    await popup.keyboard.type('ger');
    await popup.waitForTimeout(300);
    await popup.screenshot({ path: `${OUT}/popup-location-${theme}.png`, fullPage: true });
    // After Protect: websites no longer see the WebRTC address ("WebRTC OK", "Protection on").
    await popup.keyboard.press('Escape');
    await popup.getByRole('button', { name: 'Protect', exact: true }).click();
    await popup.getByText('Protection on').waitFor({ timeout: 15_000 });
    await popup.waitForTimeout(6000); // the WebRTC check runs again
    await popup.screenshot({ path: `${OUT}/popup-protected-${theme}.png`, fullPage: true });
    await popup.getByRole('button', { name: 'Undo', exact: true }).click();
    await popup.waitForTimeout(500);
    await popup.close();
    // Back to the default for the options pages (Settings shows the switch on).
    await page.evaluate(() => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...(settings ?? {}), webrtcAuto: true } })));
    const opt = await context.newPage();
    await opt.setViewportSize({ width: 1280, height: 800 });
    for (const hash of ['profiles/us', 'report', 'profiles/auto', 'settings', 'tester']) {
      await opt.goto(`chrome-extension://${id}/options.html#${hash}`);
      await opt.waitForTimeout(hash === 'report' ? 5500 : 600);
      await opt.screenshot({ path: `${OUT}/options-${hash.replace('/', '-')}-${theme}.png` });
    }
    // The country picker, open and filtered by typing “u”.
    await opt.goto(`chrome-extension://${id}/options.html#profiles/us`);
    await opt.waitForTimeout(600);
    await opt.getByRole('button', { name: /^Country:/ }).focus();
    await opt.keyboard.press('u');
    await opt.waitForTimeout(300);
    await opt.screenshot({ path: `${OUT}/options-country-picker-${theme}.png` });
    await opt.close();
  }
  const welcome = await context.newPage();
  await welcome.setViewportSize({ width: 1280, height: 800 });
  await welcome.goto(`chrome-extension://${id}/welcome.html`);
  await welcome.waitForTimeout(500);
  await welcome.screenshot({ path: `${OUT}/welcome-light.png` });
  await context.close();
  for (const s of [whoami.server, us.server, de.server]) s.close();
});
