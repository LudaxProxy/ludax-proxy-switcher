/**
 * Firefox's side of the proxy engine. Firefox cannot take an inline PAC script, and setting
 * its proxy preferences needs the private-windows permission, so every request is routed by a
 * proxy.onRequest listener that runs the same plan Chrome's PAC runs (pac.ts routeFor).
 *
 * Safety rules match Chrome's:
 *  - A route that cannot be worked out is held (sent to a closed local port), never direct.
 *  - Proxy info has no failover: if the proxy fails, the request fails.
 *  - Until the engine has given the first routing (the event page just woke), requests wait.
 */
import { HOLD, routeFor, type Route, type Routing } from './pac';
import type { Credential, ServerProfile } from './model';
import { ludaxSocksPort } from './ludax-format';

/** Firefox's proxy.ProxyInfo (only the fields used here). */
export type ProxyInfo = {
  type: 'direct' | 'http' | 'https' | 'socks' | 'socks4';
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  proxyDNS?: boolean;
  proxyAuthorizationHeader?: string;
  connectionIsolationKey?: string;
};

export type RequestDetails = {
  url: string;
  tabId: number;
  incognito?: boolean;
  originUrl?: string;
  documentUrl?: string;
};

type State = { routing: Routing; incognitoDefault: boolean; secrets: Record<string, Credential> };

let current: State | null = null;
let markReady: () => void = () => undefined;
const ready = new Promise<void>((resolve) => (markReady = resolve));

/** A new key opens a new connection through the proxy for the extension's own checks. */
let isolationKey = 'start';

export function setFirefoxRouting(state: State) {
  current = state;
  markReady();
}

/** Called before each connection check, so a rotating proxy shows a fresh exit IP. */
export function newCheckConnection() {
  isolationKey = crypto.randomUUID();
}

const DIRECT: ProxyInfo = { type: 'direct' };
const [holdHost, holdPort] = HOLD.replace(/^PROXY /, '').split(':') as [string, string];
const HELD: ProxyInfo = { type: 'http', host: holdHost, port: Number(holdPort) };

export function proxyInfo(server: ServerProfile, secrets: Record<string, Credential>): ProxyInfo {
  const host = server.host.replace(/^\[|\]$/g, '');
  const login = secrets[server.id];
  // The Ludax gateway over SOCKS5, so a changed login applies at once (see ludaxSocksPort).
  const socksPort = login ? ludaxSocksPort(server) : null;
  if (socksPort !== null)
    return { type: 'socks', host, port: socksPort, proxyDNS: true, username: login!.username, password: login!.password };
  const type = ({ http: 'http', https: 'https', socks4: 'socks4', socks5: 'socks' } as const)[server.scheme];
  const info: ProxyInfo = { type, host, port: server.port };
  if (server.scheme === 'socks5' || server.scheme === 'socks4') info.proxyDNS = true; // as Chrome: names resolve at the proxy
  if (!login) return info;
  // Firefox logs in to SOCKS5 itself, and sends an HTTPS proxy's login up front. Firefox refuses
  // the header for plain HTTP proxies (the request fails): their logins go through onAuthRequired.
  if (server.scheme === 'socks5') {
    info.username = login.username;
    info.password = login.password;
  } else if (server.scheme === 'https') {
    info.proxyAuthorizationHeader = basicAuth(login);
  }
  return info;
}

export function basicAuth({ username, password }: Credential): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `Basic ${btoa(bin)}`;
}

export function infoFor(route: Route, secrets: Record<string, Credential>): ProxyInfo {
  if (route.kind === 'direct') return DIRECT;
  if (route.kind === 'hold') return HELD;
  return proxyInfo(route.server, secrets);
}

function isOwn(d: RequestDetails): boolean {
  const base = chrome.runtime.getURL('/');
  return d.tabId === -1 && ((d.originUrl ?? '').startsWith(base) || (d.documentUrl ?? '').startsWith(base));
}

/**
 * The proxy.onRequest listener. `undefined` leaves the request to Firefox's own connection
 * settings: used for "system proxy", a PAC file at a URL (set in Firefox's settings by the
 * engine) and, if chosen, private windows.
 */
export async function onFirefoxRequest(d: RequestDetails): Promise<ProxyInfo | undefined> {
  // A listener that throws makes Firefox connect directly, so any failure holds the request.
  try {
    if (!current) await ready;
    return route(d);
  } catch {
    return HELD;
  }
}

function route(d: RequestDetails): ProxyInfo | undefined {
  const { routing, incognitoDefault, secrets } = current!;
  if (d.incognito && incognitoDefault) return undefined;
  if (routing.kind === 'direct') return DIRECT;
  if (routing.kind !== 'plan') return undefined;
  let host: string;
  try {
    host = new URL(d.url).hostname;
  } catch {
    return HELD;
  }
  const info = { ...infoFor(routeFor(routing.plan, host), secrets) };
  if (info.type !== 'direct' && isOwn(d)) info.connectionIsolationKey = isolationKey;
  return info;
}

/**
 * Firefox's network errors (NS_ERROR_*) as the Chrome codes the rest of the engine and the
 * explanations know. Codes with no proxy meaning are passed through.
 */
export function chromeCode(error: string): string {
  const e = error.replace(/^net::/, '');
  if (!e.startsWith('NS_')) return e;
  if (/PROXY_AUTHENTICATION_FAILED/.test(e)) return 'ERR_PROXY_AUTH_UNSUPPORTED';
  if (/UNKNOWN_PROXY_HOST|PROXY_CONNECTION_REFUSED|PROXY_NOT_FOUND/.test(e)) return 'ERR_PROXY_CONNECTION_FAILED';
  if (/PROXY_(BAD_GATEWAY|FORBIDDEN|GATEWAY_TIMEOUT|TOO_MANY_REQUESTS|REQUEST_TIMEOUT|BAD_REQUEST|UNAVAILABLE|CODE|TUNNEL)/.test(e))
    return 'ERR_TUNNEL_CONNECTION_FAILED';
  if (/SOCKS/.test(e)) return 'ERR_SOCKS_CONNECTION_FAILED';
  if (/PROXY/.test(e)) return 'ERR_PROXY_CONNECTION_FAILED';
  return e;
}
