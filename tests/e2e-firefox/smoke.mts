/**
 * Firefox smoke test for the LudaxProxy Switcher build, driven over WebDriver BiDi (built into
 * Firefox, no downloads). Uses the repo's local test doubles only.
 * Usage: npm run test:firefox  (node tests/e2e-firefox/smoke.mts [repo dir] [firefox.exe])
 * Needs port 7575 free (the Ludax gateway's SOCKS5 port, served by a local stand-in).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const repo = path.resolve(process.argv[2] ?? '.');
const firefoxExe = process.argv[3] ?? process.env.FIREFOX ?? 'C:/Program Files/Mozilla Firefox/firefox.exe';
const { startProxy, startWhoami, startBasicAuthSite } = await import(pathToFileURL(path.join(repo, 'tests/fixtures/servers.ts')).href);
const EXT = path.join(repo, '.output/firefox-mv3');
const UUID = '0c0ffee0-1111-4222-8333-444455556666';
const BASE = `moz-extension://${UUID}/`;
const PORT = 9333;
setTimeout(() => { console.log('GLOBAL TIMEOUT'); process.exit(1); }, 240_000);

const whoami = await startWhoami({
  A: { ip: '8.8.4.4', country: 'United States', cc: 'US', type: 'datacenter' },
  B: { ip: '1.0.0.1', country: 'Australia', cc: 'AU', type: 'residential' },
  G: { ip: '4.2.2.2', country: 'Somewhere', cc: 'US', type: 'residential' },
  Rot: { ip: '5.5.5.*', country: 'United States', cc: 'US', type: 'residential' },
});
const proxyA = await startProxy('A', whoami.port, { user: 'alice', pass: 'wonder' });
const proxyB = await startProxy('B', whoami.port, null);
const proxyR = await startProxy('R', whoami.port, null, null, 'refuseAll');
const proxyG = await startProxy('G', whoami.port, null, (u: string, p: string) => u === 'resi' && p.startsWith('basepass'));
const proxyRot = await startProxy('Rot', whoami.port, null);
const site = await startBasicAuthSite();
const http = await import('node:http');
const plain = http.createServer((_q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<p>plain</p>'));
await new Promise<void>((r) => plain.listen(0, '127.0.0.1', r));
const plainPort = (plain.address() as any).port;

// A SOCKS5 server on the Ludax gateway's residential SOCKS port (gw.ludaxproxy.com -> localhost).
// Records the login of every connection and tunnels to the mock check service.
const net = await import('node:net');
const socksLog: string[] = [];
const socks = net.createServer((c) => {
  let stage = 0;
  let buf = Buffer.alloc(0);
  c.on('error', () => undefined);
  c.on('data', function onData(d) {
    buf = Buffer.concat([buf, d]);
    if (stage === 0 && buf.length >= 2 && buf.length >= 2 + buf[1]!) {
      buf = buf.subarray(2 + buf[1]!);
      c.write(Buffer.from([5, 2])); // username/password
      stage = 1;
    }
    if (stage === 1 && buf.length >= 2) {
      const ul = buf[1]!;
      if (buf.length < 3 + ul) return;
      const pl = buf[2 + ul]!;
      if (buf.length < 3 + ul + pl) return;
      socksLog.push(buf.subarray(3 + ul, 3 + ul + pl).toString());
      buf = buf.subarray(3 + ul + pl);
      c.write(Buffer.from([1, 0]));
      stage = 2;
    }
    if (stage === 2 && buf.length >= 7) {
      c.removeListener('data', onData);
      const up = net.connect(whoami.port, '127.0.0.1', () => {
        c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
        up.pipe(c);
        c.pipe(up);
      });
      up.on('error', () => c.destroy());
    }
  });
});
await new Promise<void>((r) => socks.listen(7575, '127.0.0.1', r));

const profileDir = mkdtempSync(path.join(tmpdir(), 'lps-ff-'));
const prefs: Record<string, unknown> = {
  'extensions.webextensions.uuids': JSON.stringify({ 'switcher@ludaxproxy.com': UUID }),
  // The check hosts never reach the internet: direct requests to them go to localhost.
  'network.dns.localDomains': 'api.ludaxproxy.com,cloudflare.com,api.ipify.org,gw.ludaxproxy.com',
  'datareporting.policy.dataSubmissionEnabled': false,
  'toolkit.telemetry.enabled': false,
  'app.update.enabled': false,
  'browser.shell.checkDefaultBrowser': false,
  'browser.startup.homepage_override.mstone': 'ignore',
  'extensions.autoDisableScopes': 0,
};
writeFileSync(path.join(profileDir, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
const ff = spawn(firefoxExe, ['--headless', '--no-remote', '--profile', profileDir, `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });

let ws!: WebSocket;
for (let i = 0; i < 60; i++) {
  try {
    ws = await new Promise<WebSocket>((res, rej) => {
      const s = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
      s.onopen = () => res(s);
      s.onerror = () => rej(new Error('no'));
    });
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 500));
  }
}
let nextId = 1;
const waiting = new Map<number, (m: any) => void>();
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data));
  if (m.id && waiting.has(m.id)) waiting.get(m.id)!(m);
};
function bidi(method: string, params: object): Promise<any> {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => waiting.set(id, (m) => (m.type === 'error' ? rej(new Error(`${method}: ${m.error} ${m.message}`)) : res(m.result))));
}

const results: [string, boolean, string][] = [];
async function check(name: string, fn: () => Promise<string | true>) {
  try {
    console.log('..', name);
    const r = await Promise.race([fn(), new Promise<string>((ok) => setTimeout(() => ok('TIMEOUT 40s'), 40_000))]);
    console.log('  ->', r);
    results.push([name, r === true, r === true ? '' : r]);
  } catch (e) {
    results.push([name, false, String((e as Error).message)]);
  }
}

try {
  await bidi('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const installed = await bidi('webExtension.install', { extensionData: { type: 'path', path: EXT } });
  console.log('installed', installed.extension);
  // Automation may not open extension pages, but the extension opens its welcome page itself.
  let ctx = '';
  for (let i = 0; i < 40 && !ctx; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const tree = await bidi('browsingContext.getTree', {});
    ctx = tree.contexts.find((c: any) => c.url.startsWith(BASE))?.context ?? '';
  }
  if (!ctx) throw new Error('welcome page never opened');
  const web = (await bidi('browsingContext.create', { type: 'tab' })).context;
  const nav = async (url: string) => {
    await bidi('browsingContext.navigate', { context: web, url, wait: 'none' });
    await new Promise((r) => setTimeout(r, 2000));
  };
  async function inWeb<T = any>(fn: string): Promise<T> {
    const r = await bidi('script.callFunction', { functionDeclaration: `() => JSON.stringify((${fn})())`, target: { context: web }, awaitPromise: true });
    return JSON.parse(r.result.value ?? 'null');
  }
  async function run<T = any>(fn: string, ...args: unknown[]): Promise<T> {
    const r = await bidi('script.callFunction', {
      functionDeclaration: `async (...a) => JSON.stringify(await (${fn})(...a))`,
      arguments: args.map((v) => ({ type: 'string', value: JSON.stringify(v) })),
      target: { context: ctx },
      awaitPromise: true,
    });
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
    return JSON.parse(r.result.value ?? 'null');
  }
  const msg = (m: unknown) => run(`(x) => chrome.runtime.sendMessage(JSON.parse(x))`, m);
  const setLocal = async (v: unknown) => { await run(`(x) => chrome.storage.local.set(JSON.parse(x))`, v); await new Promise((r) => setTimeout(r, 600)); };
  const sessionState = () => run(`() => chrome.storage.session.get(null)`);
  const server = (id: string, port: number, extra = {}) => ({
    id, kind: 'server', name: id, color: '#8b5cf6', scheme: 'http', host: '127.0.0.1', port,
    bypass: ['127.0.0.1', '::1', 'localhost', '<local>'], ...extra,
  });

  await check('extension pages and background answer', async () => {
    const r = await run(`() => chrome.runtime.getManifest().browser_specific_settings.gecko.id`);
    return r === 'switcher@ludaxproxy.com' || `got ${r}`;
  });

  await check('HTTP proxy with a login: right IP, right credentials', async () => {
    await setLocal({ profiles: [server('A', proxyA.port), server('B', proxyB.port)], secrets: { A: { username: 'alice', password: 'wonder' } } });
    await msg({ type: 'setMode', mode: 'A' });
    const r = await msg({ type: 'check' });
    const last = proxyA.log.auths.at(-1);
    if (r.ip !== '8.8.4.4') return `ip ${JSON.stringify(r)} log ${JSON.stringify(proxyA.log)}`;
    if (last?.user !== 'alice' || last?.pass !== 'wonder') return `auth ${JSON.stringify(last)}`;
    return true;
  });
  console.log('   proxy A: 407 challenges =', proxyA.log.challenges, '(0 = login header sent up front)');

  await check('proxy without login', async () => {
    await msg({ type: 'setMode', mode: 'B' });
    const r = await msg({ type: 'check' });
    return r.ip === '1.0.0.1' || JSON.stringify(r);
  });

  await check('tester: tested proxy for the check only, mode restored', async () => {
    await msg({ type: 'setMode', mode: 'A' });
    const r = await msg({ type: 'test', input: { profileId: 'B' } });
    const back = await msg({ type: 'check' });
    return (r.ip === '1.0.0.1' && back.ip === '8.8.4.4') || `${JSON.stringify(r)} / ${JSON.stringify(back)}`;
  });

  await check('HTTP proxy: Firefox keeps the first login (needs restart, as Chrome)', async () => {
    await setLocal({ profiles: [server('G', proxyG.port)], secrets: { G: { username: 'resi', password: 'basepass-country-us' } } });
    await msg({ type: 'setMode', mode: 'G' });
    const us = await msg({ type: 'check' });
    await setLocal({ secrets: { G: { username: 'resi', password: 'basepass-country-de' } } });
    const de = await msg({ type: 'check' });
    console.log(`   HTTP proxy: ${us.countryCode} -> ${de.countryCode} (US -> US = known limit)`);
    return us.countryCode === 'US' || JSON.stringify(us);
  });

  await check('LudaxProxy profile: SOCKS5 with the login, new country applies at once', async () => {
    const ludax = server('L', 7777, { host: 'gw.ludaxproxy.com', ludax: { product: 'residential', country: 'us', state: '', city: '', sticky: false, minutes: 10, session: '' } });
    await setLocal({ profiles: [ludax], secrets: { L: { username: 'resi-test', password: 'pw-country-us' } } });
    await msg({ type: 'setMode', mode: 'L' });
    const r1 = await msg({ type: 'check' });
    const n = socksLog.length;
    await setLocal({ secrets: { L: { username: 'resi-test', password: 'pw-country-de' } } });
    const r2 = await msg({ type: 'check' });
    const after = socksLog.slice(n);
    console.log('   socks logins:', JSON.stringify(socksLog));
    if (r1.error || r2.error) return `check failed ${JSON.stringify(r1)} ${JSON.stringify(r2)}`;
    return (after.length > 0 && after.every((p) => p === 'pw-country-de')) || `after change: ${JSON.stringify(after)}`;
  });

  await check('rotating proxy: each check gets a new connection', async () => {
    await setLocal({ profiles: [server('Rot', proxyRot.port)], secrets: {} });
    await msg({ type: 'setMode', mode: 'Rot' });
    const a = await msg({ type: 'check' });
    const b = await msg({ type: 'check' });
    return (a.ip && b.ip && a.ip !== b.ip) || `${JSON.stringify(a)} / ${JSON.stringify(b)}`;
  });

  await check('auto switch: rule to one proxy, fallback to another', async () => {
    await setLocal({
      profiles: [server('A', proxyA.port), server('B', proxyB.port), {
        id: 'S', kind: 'switch', name: 'S', color: '#8b5cf6', fallback: 'A',
        rules: [{ id: 'r', type: 'wildcard', pattern: 'ludaxproxy.com', target: 'B', enabled: true }],
      }],
      secrets: { A: { username: 'alice', password: 'wonder' } },
    });
    await msg({ type: 'setMode', mode: 'S' });
    const r = await msg({ type: 'check' });
    return r.ip === '1.0.0.1' || JSON.stringify(r);
  });

  await check('refusing proxy: never falls back to direct', async () => {
    await setLocal({ profiles: [server('R', proxyR.port)], secrets: {} });
    await msg({ type: 'setMode', mode: 'R' });
    const before = whoami.hits.filter((h: any) => h.proxy === 'direct').length;
    const r = await msg({ type: 'check' });
    const after = whoami.hits.filter((h: any) => h.proxy === 'direct').length;
    if (after !== before) return 'went direct!';
    return (r.error ? true : JSON.stringify(r)) as true | string;
  });
  console.log('   health after refusing proxy:', JSON.stringify((await sessionState().catch((e: Error) => e.message))?.health));

  await check('a website’s own login never gets proxy credentials', async () => {
    await setLocal({ profiles: [server('A', proxyA.port)], secrets: { A: { username: 'alice', password: 'wonder' } }, mode: 'direct' });
    await msg({ type: 'setMode', mode: 'direct' });
    await Promise.race([nav(`http://localhost:${site.port}/`).catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]);
    return site.seen.length === 0 || JSON.stringify(site.seen);
  });

  await check('time zone + language reach web pages', async () => {
    const settings = (await run(`() => chrome.storage.local.get('settings')`)).settings;
    await setLocal({ settings: { ...settings, tzMode: 'manual', tzManual: 'Asia/Tokyo', langMode: 'manual', langManual: 'ja-JP' } });
    await new Promise((r) => setTimeout(r, 1500));
    const sp = (await sessionState()).spoof;
    await nav(`http://localhost:${plainPort}/`);
    const tz = await inWeb(`() => [Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language]`);
    return (tz[0] === 'Asia/Tokyo' && tz[1] === 'ja-JP') || `session ${JSON.stringify(sp)}, page ${JSON.stringify(tz)}`;
  });

  await check('WebRTC protection setting is controllable', async () => {
    const r = await run(`() => chrome.privacy.network.webRTCIPHandlingPolicy.get({})`);
    return /controll/.test(r.levelOfControl) || JSON.stringify(r);
  });

  await check('popup renders', async () => {
    const frame = await run(`() => new Promise((ok) => { const f = document.createElement('iframe'); f.src = 'popup.html'; f.style.width = '400px'; f.style.height = '600px'; f.onload = () => setTimeout(() => ok(f.contentDocument.body.innerText.slice(0, 300)), 1200); document.body.appendChild(f); })`);
    const text = String(frame);
    return text.length > 20 || `body: ${text}`;
  });
} finally {
  for (const [n, ok, why] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${why ? '  -> ' + why : ''}`);
  process.exitCode = results.every(([, ok]) => ok) && results.length > 0 ? 0 : 1;
  try { ws?.close(); } catch {}
  ff.kill();
  for (const s of [whoami.server, proxyA.server, proxyB.server, proxyR.server, proxyG.server, proxyRot.server, site.server, plain, socks]) s.close();
  setTimeout(() => process.exit(process.exitCode ?? 0), 300);
}
