/**
 * Local test doubles, so end-to-end tests never touch production:
 *  - a mock "whoami" HTTPS server (self-signed; Chromium runs with --ignore-certificate-errors
 *    and resolves api.ludaxproxy.com to it);
 *  - HTTP proxies with optional Basic login that tunnel api.ludaxproxy.com to the mock and
 *    remember which proxy + login carried each tunnel, so the mock can answer per proxy;
 *  - a website that asks for its own HTTP Basic login (must never get proxy credentials).
 */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import selfsigned from 'selfsigned';

/** seq: this proxy's tunnel number, so a rotating identity (ip with `*`) changes per connection. */
type Tunnel = { proxy: string; user: string; pass: string; seq?: number };
/** mock-side remote port -> who carried it */
const tunnels = new Map<number, Tunnel>();

/** `org`: the network name the check reports (screenshots); tests get "Mock <proxy>". */
export type MockIdentity = { ip: string; country: string; cc: string; type: string; org?: string };
export const DIRECT_IDENTITY: MockIdentity = { ip: '9.9.9.9', country: 'Switzerland', cc: 'CH', type: 'residential' };

export async function startWhoami(proxies: Record<string, MockIdentity>) {
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'api.ludaxproxy.com' }], {
    keySize: 2048,
    extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'api.ludaxproxy.com' }] }],
  });
  const hits: Tunnel[] = [];
  const server = https.createServer({ key: pems.private, cert: pems.cert }, (req, res) => {
    const via = tunnels.get(req.socket.remotePort ?? -1);
    hits.push(via ?? { proxy: 'direct', user: '', pass: '' });
    const base = via ? proxies[via.proxy]! : DIRECT_IDENTITY;
    const cc = via?.pass.match(/-country-([a-z]{2})/)?.[1]?.toUpperCase() ?? base.cc;
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' });
    res.end(
      JSON.stringify({
        ip: base.ip.replace('*', String(via?.seq ?? 0)),
        country: base.country,
        type: base.type,
        tls_profile: null,
        latency_ms: 3,
        debug: { ja4: 't13d1516h2_8daaf6152771_02713d6af862', h2: '1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p', tls_version: 'TLSv1_3', http_version: 'HTTP/2', country_code: cc, asn: 64500, as_org: base.org ?? `Mock ${via?.proxy ?? 'direct'}`, user_agent: req.headers['user-agent'] ?? '', accept_language: req.headers['accept-language'] ?? '' },
      }),
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: (server.address() as AddressInfo).port, hits };
}

export type ProxyLog = { auths: { user: string; pass: string }[]; challenges: number; connects: number };

export async function startProxy(
  name: string,
  whoamiPort: number,
  login: { user: string; pass: string } | null,
  accept?: ((u: string, p: string) => boolean) | null,
  /**
   * 'normal': tunnels only to the mock check service. 'refuseAll': answers every CONNECT with
   * 502. 'refuseChecks': refuses the check services (like a provider refusing those hosts) but
   * tunnels any other site to the mock, so pages load.
   */
  policy: 'normal' | 'refuseAll' | 'refuseChecks' = 'normal',
) {
  const CHECKS = new Set(['api.ludaxproxy.com', 'cloudflare.com', 'api.ipify.org']);
  const log: ProxyLog = { auths: [], challenges: 0, connects: 0 };
  let tunnelSeq = 0;
  const check = (header: string | undefined): Tunnel | null => {
    if (!login && !accept) return { proxy: name, user: '', pass: '' };
    const m = header?.match(/^Basic\s+(.+)$/i);
    if (!m) return null;
    const [user, ...rest] = Buffer.from(m[1]!, 'base64').toString().split(':');
    const pass = rest.join(':');
    log.auths.push({ user: user!, pass });
    const ok = accept ? accept(user!, pass) : user === login!.user && pass === login!.pass;
    return ok ? { proxy: name, user: user!, pass } : null;
  };
  const server = http.createServer((req, res) => {
    // Plain-HTTP proxying is not needed by the tests.
    res.writeHead(502).end();
  });
  server.on('connect', (req, socket: net.Socket, head) => {
    log.connects++;
    const who = check(req.headers['proxy-authorization']);
    if (!who) {
      log.challenges++;
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="test"\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const [host, port] = (req.url ?? '').split(':');
    const refuse =
      policy === 'refuseAll' ||
      (policy === 'refuseChecks' ? CHECKS.has(host ?? '') : host !== 'api.ludaxproxy.com' || port !== '443');
    if (refuse) {
      // Like the Ludax gateway when its upstream refuses the target.
      socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
      return;
    }
    const seq = ++tunnelSeq;
    const upstream = net.connect(whoamiPort, '127.0.0.1', () => {
      tunnels.set(upstream.localPort!, { ...who, seq });
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: (server.address() as AddressInfo).port, log };
}

/** A site with its own Basic login. Records every Authorization header it receives. */
export async function startBasicAuthSite() {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    if (req.headers.authorization) seen.push(req.headers.authorization);
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="site"', 'content-type': 'text/plain' }).end('login please');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: (server.address() as AddressInfo).port, seen };
}
