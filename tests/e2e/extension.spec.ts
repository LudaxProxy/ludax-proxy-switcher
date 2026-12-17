/**
 * End-to-end tests in real Chromium with the built extension, against local test doubles only
 * (tests/fixtures/servers.ts). api.ludaxproxy.com and stun.cloudflare.com resolve to localhost,
 * so nothing here reaches production.
 */
import { test, expect, chromium, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startBasicAuthSite, startProxy, startWhoami } from '../fixtures/servers';

const EXT = path.resolve('.output/chrome-mv3');

let context: BrowserContext;
let worker: Worker;
let page: Page;
let extId: string;
let whoami: Awaited<ReturnType<typeof startWhoami>>;
let proxyA: Awaited<ReturnType<typeof startProxy>>;
let proxyB: Awaited<ReturnType<typeof startProxy>>;
let proxyC: Awaited<ReturnType<typeof startProxy>>;
let proxyRefuse: Awaited<ReturnType<typeof startProxy>>;
let proxyPicky: Awaited<ReturnType<typeof startProxy>>;
let proxyGeo: Awaited<ReturnType<typeof startProxy>>;
let proxyRot: Awaited<ReturnType<typeof startProxy>>;
let site: Awaited<ReturnType<typeof startBasicAuthSite>>;
let blackhole: net.Server;
let blackholePort: number;

const server = (id: string, port: number, extra: Record<string, unknown> = {}) => ({
  id, kind: 'server', name: id, color: '#8b5cf6', scheme: 'http', host: '127.0.0.1', port,
  bypass: ['127.0.0.1', '::1', 'localhost', '<local>'], ...extra,
});

async function msg<T = any>(m: unknown): Promise<T> {
  return page.evaluate((x) => chrome.runtime.sendMessage(x), m) as Promise<T>;
}
async function setLocal(v: Record<string, unknown>) {
  await page.evaluate((x) => chrome.storage.local.set(x), v);
}
async function getLocal(keys: string[]) {
  return page.evaluate((k) => chrome.storage.local.get(k), keys) as Promise<Record<string, any>>;
}
async function proxySetting() {
  return page.evaluate(() => chrome.proxy.settings.get({})) as Promise<{ value: any; levelOfControl: string }>;
}
async function session() {
  return page.evaluate(() => chrome.storage.session.get(null)) as Promise<Record<string, any>>;
}

test.beforeAll(async () => {
  whoami = await startWhoami({
    A: { ip: '8.8.4.4', country: 'United States', cc: 'US', type: 'datacenter' },
    B: { ip: '1.0.0.1', country: 'Australia', cc: 'AU', type: 'residential' },
    C: { ip: '4.4.4.4', country: 'United States', cc: 'US', type: 'residential' },
    P: { ip: '4.4.8.8', country: 'United States', cc: 'US', type: 'residential' },
    G: { ip: '4.2.2.2', country: 'Somewhere', cc: 'US', type: 'residential' },
    Rot: { ip: '5.5.5.*', country: 'United States', cc: 'US', type: 'residential' },
  });
  proxyA = await startProxy('A', whoami.port, { user: 'alice', pass: 'wonder' });
  proxyB = await startProxy('B', whoami.port, null);
  proxyC = await startProxy('C', whoami.port, { user: 'carol', pass: 'right' });
  proxyRefuse = await startProxy('R', whoami.port, null, null, 'refuseAll');
  proxyPicky = await startProxy('P', whoami.port, null, null, 'refuseChecks');
  proxyGeo = await startProxy('G', whoami.port, null, (u, p) => u === 'resi-lx_test' && p.startsWith('basepass'));
  proxyRot = await startProxy('Rot', whoami.port, null);
  site = await startBasicAuthSite();
  blackhole = net.createServer(() => undefined); // accepts, never answers
  await new Promise<void>((r) => blackhole.listen(0, '127.0.0.1', r));
  blackholePort = (blackhole.address() as net.AddressInfo).port;

  const userDataDir = mkdtempSync(path.join(tmpdir(), 'lps-e2e-'));
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--ignore-certificate-errors',
      `--host-resolver-rules=MAP api.ludaxproxy.com:443 127.0.0.1:${whoami.port}, MAP stun.cloudflare.com 127.0.0.1, MAP cloudflare.com 127.0.0.1:9, MAP api.ipify.org 127.0.0.1:9`,
    ],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extId = new URL(worker.url()).host;
  page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/options.html`);
});

test.afterAll(async () => {
  await context?.close();
  for (const s of [whoami?.server, proxyA?.server, proxyB?.server, proxyC?.server, proxyRefuse?.server, proxyPicky?.server, proxyGeo?.server, site?.server, blackhole]) s?.close();
});

test('direct check goes to the (mocked) check service with no proxy', async () => {
  const r = await msg({ type: 'check' });
  expect(r.ip).toBe('9.9.9.9');
  expect(r.countryCode).toBe('CH');
  expect(whoami.hits.at(-1)?.proxy).toBe('direct');
});

test('switching to a proxy with a login: Chrome gets the right credentials and the IP changes', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port)], secrets: { A: { username: 'alice', password: 'wonder' } } });
  await msg({ type: 'setMode', mode: 'A' });
  const setting = await proxySetting();
  expect(setting.levelOfControl).toBe('controlled_by_this_extension');
  expect(setting.value.mode).toBe('pac_script');
  expect(setting.value.pacScript.mandatory).toBe(true);
  const r = await msg({ type: 'check' });
  expect(r.ip).toBe('8.8.4.4');
  expect(r.type).toBe('datacenter');
  expect(proxyA.log.auths.at(-1)).toEqual({ user: 'alice', pass: 'wonder' });
});

test('a website’s own login prompt never gets proxy credentials', async () => {
  const tab = await context.newPage();
  try {
    // Headless Chromium cancels the site's login prompt itself (ERR_INVALID_AUTH_CREDENTIALS
    // or a 401): either way the extension must not have answered it.
    await tab.goto(`http://localhost:${site.port}/`).catch(() => undefined);
  } finally {
    await tab.close();
  }
  expect(site.seen).toEqual([]);
});

test('tester: only the test request uses the tested proxy, then the user’s mode is restored', async () => {
  const before = await proxySetting();
  const r = await msg({ type: 'test', input: { profileId: 'B' } });
  expect(r.ip).toBe('1.0.0.1');
  const after = await proxySetting();
  expect(after.value).toEqual(before.value);
  expect((await getLocal(['test'])).test).toBeNull();
});

test('wrong password: no login loop, health shows the login problem', async () => {
  // A server Chrome has never logged in to (a changed password on a known server would be
  // hidden by Chrome's login cache; see the Phase 0 finding test).
  await setLocal({
    profiles: [server('A', proxyA.port), server('B', proxyB.port), server('C', proxyC.port)],
    secrets: { A: { username: 'alice', password: 'wonder' }, C: { username: 'carol', password: 'WRONG' } },
  });
  await msg({ type: 'setMode', mode: 'C' });
  const r = await msg({ type: 'check' });
  expect(r.error).toBeTruthy();
  expect(proxyC.log.auths.every((a) => a.pass === 'WRONG')).toBe(true);
  // Bounded, never a loop: each check opens fresh connections (three check addresses, at most
  // one unanswered challenge plus two refused answers each), so one more check adds at most 9.
  const before = proxyC.log.challenges;
  await msg({ type: 'check' });
  expect(proxyC.log.challenges - before).toBeLessThanOrEqual(9);
  await expect.poll(async () => (await session()).health?.status, { message: JSON.stringify((await session()).health) }).toBe('auth');
  await msg({ type: 'setMode', mode: 'A' });
});

test('dead proxy: traffic is blocked, never sent direct, and the cause is “cannot reach”', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port), server('dead', 1 /* nothing listens: connection refused */)] });
  await msg({ type: 'setMode', mode: 'dead' });
  const hitsBefore = whoami.hits.length;
  const r = await msg({ type: 'check' });
  expect(r.error).toBeTruthy();
  expect(r.detail).toBe('ERR_PROXY_CONNECTION_FAILED');
  // No request reached the check service directly while the proxy was dead.
  expect(whoami.hits.slice(hitsBefore).filter((h) => h.proxy === 'direct')).toEqual([]);
  await expect.poll(async () => (await session()).health).toMatchObject({ status: 'down', error: 'ERR_PROXY_CONNECTION_FAILED' });
  await msg({ type: 'setMode', mode: 'A' });
});

test('one site refused by the proxy does not mark a working proxy as down', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port)], secrets: { A: { username: 'alice', password: 'wonder' } } });
  await msg({ type: 'setMode', mode: 'B' });
  await msg({ type: 'check' });
  const tab = await context.newPage();
  // Proxy B only opens tunnels to the check service: this site gets ERR_TUNNEL_CONNECTION_FAILED.
  await tab.goto('https://blocked.example/').catch(() => undefined);
  await tab.close();
  await page.waitForTimeout(1500);
  expect((await session()).health.status).toBe('ok');
});

test('a proxy that refuses only the check services but serves websites is not reported as down', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port), server('P', proxyPicky.port)] });
  await msg({ type: 'setMode', mode: 'P' });
  const r = await msg({ type: 'check' });
  expect(r).toMatchObject({ error: 'check_refused', detail: 'ERR_TUNNEL_CONNECTION_FAILED' });
  const tab = await context.newPage();
  const res = await tab.goto('https://some-website.example/');
  expect(res?.ok()).toBe(true); // the page loads through the proxy
  await tab.close();
  await page.waitForTimeout(1000);
  expect((await session()).health.status).toBe('ok');
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByText(/refused the connection check/)).toBeVisible();
  await expect(popup.getByText(/Your traffic is blocked/)).toHaveCount(0);
  await popup.close();
  await msg({ type: 'setMode', mode: 'A' });
});

test('a proxy that refuses every connection (pages too) is reported as “refused”, not “not responding”', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port), server('R', proxyRefuse.port)] });
  await msg({ type: 'setMode', mode: 'R' });
  const tab = await context.newPage();
  await tab.goto('https://some-website.example/').catch(() => undefined); // pages fail too
  await tab.close();
  await expect.poll(async () => (await session()).health, { timeout: 20_000 }).toMatchObject({
    status: 'down',
    error: 'ERR_TUNNEL_CONNECTION_FAILED',
  });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByText(/answered but refused to open the connection/)).toBeVisible();
  await expect(popup.getByText(/not responding/)).toHaveCount(0);
  await popup.close();
  await msg({ type: 'setMode', mode: 'A' });
});

test('worker stopped in the middle of a test: the user’s mode is restored on the next wake', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port), server('slow', blackholePort)] });
  const expected = (await proxySetting()).value;
  void msg({ type: 'test', input: { profileId: 'slow' } }).catch(() => undefined);
  await expect.poll(async () => (await getLocal(['test'])).test?.server?.id).toBe('slow');
  const cdp = await context.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  // Wake the worker with any message; its first reconcile clears the leftover record.
  await page.reload();
  await expect.poll(async () => (await msg({ type: 'check' }).catch(() => ({})), (await getLocal(['test'])).test ?? null), { timeout: 20_000 }).toBeNull();
  expect((await proxySetting()).value).toEqual(expected);
});

test('a new LudaxProxy country applies at once: the extension refreshes Chrome’s saved proxy login', async () => {
  const ludax = (country: string) => ({
    ludax: { product: 'residential', country, state: '', city: '', sticky: false, minutes: 30, session: '' },
  });
  await setLocal({
    profiles: [server('A', proxyA.port), server('B', proxyB.port), server('G', proxyGeo.port, ludax('us'))],
    secrets: { G: { username: 'resi-lx_test', password: 'basepass-country-us' } },
  });
  await msg({ type: 'setMode', mode: 'G' });
  const first = await msg({ type: 'check' });
  await setLocal({
    profiles: [server('A', proxyA.port), server('B', proxyB.port), server('G', proxyGeo.port, ludax('de'))],
    secrets: { G: { username: 'resi-lx_test', password: 'basepass-country-de' } },
  });
  await page.waitForTimeout(500);
  const second = await msg({ type: 'check' });
  const identity = (await session()).identity;
  // Chrome alone keeps the old login until it restarts (Phase 0); the extension clears it.
  expect(second.countryCode).toBe('DE');
  expect(identity.expectedCountry).toBe('DE');
  const finding = {
    firstCountry: first.countryCode,
    secondCountry: second.countryCode,
    chromeKeptOldLogin: second.countryCode === 'US', // false since 0.1.4
    authsSeenByProxy: proxyGeo.log.auths.map((a) => a.pass),
  };
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/login-cache-finding.json', JSON.stringify(finding, null, 2));
  console.log('LOGIN CACHE FINDING', finding);
  expect(first.countryCode).toBe('US');
});

test('rotating proxy: every check opens a new connection, so “Check again” shows the new IP', async () => {
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port), server('Rot', proxyRot.port)], secrets: { A: { username: 'alice', password: 'wonder' } } });
  await msg({ type: 'setMode', mode: 'Rot' });
  const ips = [];
  for (let i = 0; i < 3; i++) ips.push((await msg({ type: 'check' })).ip);
  expect(new Set(ips).size).toBe(3);
  expect(ips.every((ip: string) => /^5\.5\.5\.\d+$/.test(ip))).toBe(true);
});

async function webrtcPolicy() {
  return page.evaluate(() => chrome.privacy.network.webRTCIPHandlingPolicy.get({})) as Promise<{ value: string; levelOfControl: string }>;
}

test('automatic WebRTC protection: on with a proxy, off again on Direct, never undoes a manual Protect', async () => {
  await setLocal({ settings: { webrtcAuto: true } });
  await msg({ type: 'setMode', mode: 'B' });
  await expect.poll(async () => (await webrtcPolicy()).value).toBe('disable_non_proxied_udp');
  expect((await webrtcPolicy()).levelOfControl).toBe('controlled_by_this_extension');

  await msg({ type: 'setMode', mode: 'direct' });
  await expect.poll(async () => (await webrtcPolicy()).levelOfControl).not.toBe('controlled_by_this_extension');

  // Protection the user turned on by hand stays on Direct.
  await page.evaluate(async () => {
    await chrome.privacy.network.webRTCIPHandlingPolicy.set({ value: 'disable_non_proxied_udp' });
    await chrome.storage.local.set({ webrtcAutoApplied: false });
  });
  await msg({ type: 'setMode', mode: 'B' });
  await msg({ type: 'setMode', mode: 'direct' });
  await page.waitForTimeout(500);
  expect((await webrtcPolicy()).value).toBe('disable_non_proxied_udp');
  await page.evaluate(() => chrome.privacy.network.webRTCIPHandlingPolicy.clear({}));
});

test('automatic WebRTC protection: the open popup shows it protected, never a leak, after switching to a proxy', async () => {
  await setLocal({ settings: { webrtcAuto: true } });
  await msg({ type: 'setMode', mode: 'direct' });
  await page.evaluate(() => chrome.privacy.network.webRTCIPHandlingPolicy.clear({}));
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByRole('radio', { name: /Direct/ })).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  await popup.getByRole('radio', { name: /^Rot/ }).click();
  await expect(popup.getByText('Protection on', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(popup.getByRole('button', { name: 'Protect' })).toHaveCount(0);
  await popup.getByRole('radio', { name: /Direct/ }).click();
  await expect.poll(async () => (await webrtcPolicy()).levelOfControl).not.toBe('controlled_by_this_extension');
  await expect(popup.getByText('Protection on', { exact: true })).toHaveCount(0);
  await popup.close();
});

test('WebRTC Protect sets Chrome’s policy and Undo clears it', async () => {
  await setLocal({ settings: { webrtcAuto: false } });
  await msg({ type: 'setMode', mode: 'Rot' });
  const report = await context.newPage();
  await report.goto(`chrome-extension://${extId}/options.html#report`);
  const protect = report.getByRole('button', { name: 'Protect' });
  await protect.waitFor({ timeout: 15_000 });
  await protect.click();
  await expect.poll(() => report.evaluate(() => chrome.privacy.network.webRTCIPHandlingPolicy.get({}).then((r) => r.value))).toBe(
    'disable_non_proxied_udp',
  );
  // Websites get no WebRTC address now, so the check says so (it used to keep showing a leak).
  await expect(report.getByText(/No leak found/)).toBeVisible({ timeout: 15_000 });
  await report.getByRole('button', { name: 'Undo' }).click();
  await expect
    .poll(() => report.evaluate(() => chrome.privacy.network.webRTCIPHandlingPolicy.get({}).then((r) => r.levelOfControl)))
    .not.toBe('controlled_by_this_extension');
  await report.close();
});

test('popup renders the active proxy and its checks', async () => {
  await msg({ type: 'setMode', mode: 'B' });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await expect(popup.getByText('1.0.0.1', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(popup.getByRole('radio', { name: /B/ })).toHaveAttribute('aria-checked', 'true');
  await popup.close();
});

test('time zone, language and location block: manual choice and “match my IP” (proxy, and VPN on Direct) reach web pages', async () => {
  const web = await context.newPage();
  const seen = async () => {
    await web.goto('https://api.ludaxproxy.com/whoami?page=' + Math.random());
    const body = JSON.parse(await web.innerText('body'));
    return web.evaluate((al) => ({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, lang: navigator.language, al, offset: new Date(Date.UTC(2026, 0, 1)).getTimezoneOffset() }), body.debug.accept_language);
  };
  const settings = (patch: Record<string, unknown>) =>
    page.evaluate((p) => chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...(settings ?? {}), ...p } })), patch);
  await msg({ type: 'setMode', mode: 'direct' });
  await settings({ tzMode: 'manual', tzManual: 'Asia/Tokyo', langMode: 'manual', langManual: 'ja-JP' });
  await expect.poll(async () => (await session()).spoof?.tz).toBe('Asia/Tokyo');
  expect(await seen()).toEqual({ tz: 'Asia/Tokyo', lang: 'ja-JP', al: 'ja-JP,ja;q=0.9,en-US;q=0.8,en;q=0.7', offset: -540 });

  // Auto: the country of the proxy in use (B reports Australia).
  await settings({ tzMode: 'auto', langMode: 'auto' });
  await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port)], secrets: { A: { username: 'alice', password: 'wonder' } } });
  await msg({ type: 'setMode', mode: 'B' });
  await msg({ type: 'check' });
  await expect.poll(async () => (await session()).spoof).toEqual({ tz: 'Australia/Sydney', lang: 'en-AU', geo: true });
  const au = await seen();
  expect(au.tz).toBe('Australia/Sydney');
  expect(au.lang).toBe('en-AU');
  // Location requests get the "blocked" answer at once, and the permission matches it.
  expect(
    await web.evaluate(async () => {
      const error = await new Promise<{ code: number; isError: boolean; message?: string; own?: number; json?: string; getterNative?: boolean }>((resolve) =>
        navigator.geolocation.getCurrentPosition(
          () => resolve({ code: 0, isError: false }),
          (e) => resolve({ code: e.code, isError: e instanceof GeolocationPositionError, message: e.message, own: Object.getOwnPropertyNames(e).length, json: JSON.stringify(e), getterNative: String(Object.getOwnPropertyDescriptor(GeolocationPositionError.prototype, 'code')!.get).includes('[native code]') }),
        ),
      );
      const watch = await new Promise<number>((resolve) => navigator.geolocation.watchPosition(() => resolve(-1), (e) => resolve(e.code)));
      const state = (await navigator.permissions.query({ name: 'geolocation' })).state;
      return { ...error, watch, state, native: String(navigator.geolocation.getCurrentPosition).includes('[native code]') };
    }),
  ).toEqual({ code: 1, isError: true, message: 'User denied Geolocation', own: 0, json: '{}', getterNative: true, watch: 1, state: 'denied', native: true });

  // Direct: the check reports Switzerland, and this computer's clock is not Swiss, as behind an
  // OS-level VPN: auto follows the IP there too (time zone, language, header, location block).
  const realZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(realZone).not.toBe('Europe/Zurich');
  await msg({ type: 'setMode', mode: 'direct' });
  await msg({ type: 'check' });
  await expect.poll(async () => (await session()).spoof).toEqual({ tz: 'Europe/Zurich', lang: 'de-CH', geo: true });
  const ch = await seen();
  expect(ch.tz).toBe('Europe/Zurich');
  expect(ch.lang).toBe('de-CH');
  expect(ch.al).toBe('de-CH,de;q=0.9,en-US;q=0.8,en;q=0.7');
  // The keyboard layout matches the language too (Swiss QWERTZ), on the real KeyboardLayoutMap.
  expect(
    await web.evaluate(async () => {
      const m = await (navigator as any).keyboard.getLayoutMap();
      const K = (globalThis as any).KeyboardLayoutMap;
      return {
        y: m.get('KeyY'), z: m.get('KeyZ'), semi: m.get('Semicolon'), q: m.has('KeyQ'), size: m.size,
        listed: [...m].length, listedY: Object.fromEntries([...m]).KeyY, entriesSemi: Object.fromEntries(m.entries()).Semicolon,
        keys: [...m.keys()].includes('KeyY'), values: [...m.values()].includes('ö'),
        forEach: (() => { let n = 0; let y = ''; m.forEach((v: string, k: string, map: unknown) => { n++; if (k === 'KeyY' && map === m) y = v; }); return `${n}:${y}`; })(),
        real: m instanceof K, native: String(K.prototype.get).includes('[native code]'),
      };
    }),
  ).toEqual({
    y: 'z', z: 'y', semi: 'ö', q: true, size: 48, listed: 48, listedY: 'z', entriesSemi: 'ö', keys: true, values: true, forEach: '48:z', real: true, native: true,
  });

  // Off gives the real values back.
  await settings({ tzMode: 'off', langMode: 'off', geoBlock: false });
  await expect.poll(async () => (await session()).spoof).toEqual({ tz: null, lang: null, geo: false });
  expect((await seen()).tz).toBe(realZone);
  await settings({ geoBlock: true });
  await web.close();
});
