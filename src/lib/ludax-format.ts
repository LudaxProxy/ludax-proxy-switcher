/**
 * Builds a Ludax login locally from the credentials the user copies from their own Ludax
 * dashboard. Nothing is fetched: the format mirrors the documented one (the Ludax
 * dashboard's Generate tool): user `<resi|premium>-<USER>`, password
 * `<PASS>[-session-<id>-time-<min>][-country-<cc>[-state-<s>][-city-<c>]][-asn-<n>][-os-<device>]`
 * (ASN and device: Premium only).
 */
import type { LudaxMeta } from './model';

/**
 * Gateway defaults (editable in the profile, in case they ever change). HTTP is what Chrome
 * uses; SOCKS5 needs a login, which Chrome cannot send, so it is offered for apps and code.
 */
export const LUDAX_GATEWAY = {
  host: 'gw.ludaxproxy.com',
  // As published on ludaxproxy.com/pricing (both are residential IPs: Normal and Premium pool).
  ports: { residential: 7777, premium: 8080 },
  socksPorts: { residential: 7575, premium: 1080 },
} as const;

export type LudaxProtocol = 'http' | 'socks5';

/** Devices the Premium pool can target (`-os-`). */
export const PREMIUM_DEVICES = ['windows', 'android', 'ios', 'macos'];

/** Ports 0.1.3 wrongly set (it swapped the pools' ports); moved back on update. */
const OLD_PORTS = { residential: 8080, premium: 7777 } as const;

/**
 * Moves Ludax profiles still on the old default port to the current one. Ports the user typed
 * themselves (anything else) are left alone. Returns null when nothing changed.
 */
export function fixLudaxPorts<P extends { kind: string }>(profiles: P[]): P[] | null {
  let changed = false;
  const next = profiles.map((p) => {
    const s = p as unknown as { kind: string; host?: string; port?: number; ludax?: LudaxMeta };
    if (s.kind !== 'server' || !s.ludax || s.host !== LUDAX_GATEWAY.host) return p;
    if (s.port !== OLD_PORTS[s.ludax.product]) return p;
    changed = true;
    return { ...p, port: LUDAX_GATEWAY.ports[s.ludax.product] };
  });
  return changed ? next : null;
}

export type LudaxInput = LudaxMeta & { baseUser: string; basePassword: string };
export type LudaxLogin = { username: string; password: string };

export function normalizeState(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
}

export function normalizeCity(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 60);
}

/** Strips a pasted `resi-` / `premium-` prefix and any targeting the user pasted along. */
export function cleanBaseUser(user: string): string {
  return user.trim().replace(/^(resi|premi|premium)-/i, '').split('-')[0]!.slice(0, 64);
}

export function cleanBasePassword(pass: string): string {
  return pass.trim().split('-')[0]!.slice(0, 128);
}

export function newSession(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export type LudaxProblem = 'user' | 'password' | 'city_needs_state' | null;

export function ludaxProblem(input: LudaxInput): LudaxProblem {
  if (!/^[A-Za-z0-9_]{3,64}$/.test(cleanBaseUser(input.baseUser))) return 'user';
  if (!/^[A-Za-z0-9_]{4,128}$/.test(cleanBasePassword(input.basePassword))) return 'password';
  if (input.product === 'premium' && input.city && !input.state) return 'city_needs_state';
  return null;
}

export function ludaxLogin(input: LudaxInput): LudaxLogin {
  const prefix = input.product === 'premium' ? 'premium' : 'resi';
  const username = `${prefix}-${cleanBaseUser(input.baseUser)}`;
  let password = cleanBasePassword(input.basePassword);
  if (input.sticky) {
    const session = input.session || newSession();
    password += `-session-${session}-time-${Math.max(1, Math.min(1000, Math.round(input.minutes)))}`;
  }
  const cc = input.country.toLowerCase();
  if (/^[a-z]{2}$/.test(cc)) {
    password += `-country-${cc}`;
    const state = normalizeState(input.state);
    const city = normalizeCity(input.city);
    if (state) password += `-state-${state}`;
    if (city && (input.product !== 'premium' || state)) password += `-city-${city}`;
  }
  if (input.product === 'premium' && input.asn && /^[1-9][0-9]{0,9}$/.test(input.asn)) password += `-asn-${input.asn}`;
  if (input.product === 'premium' && input.device && PREMIUM_DEVICES.includes(input.device)) password += `-os-${input.device}`;
  return { username, password };
}

/** Is this profile's host the Ludax gateway? (Offers are never shown to Ludax users.) */
export function isLudaxHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'ludaxproxy.com' || h.endsWith('.ludaxproxy.com');
}

/**
 * Firefox only: the gateway's SOCKS5 port for a Ludax HTTP profile on a default port, else null.
 * Firefox keeps an HTTP proxy's login until it restarts, but sends a SOCKS5 login with every
 * connection, so over SOCKS5 a new country or session applies at once.
 */
export function ludaxSocksPort(p: { scheme: string; host: string; port: number }): number | null {
  if (p.scheme !== 'http' || !isLudaxHost(p.host)) return null;
  if (p.port === LUDAX_GATEWAY.ports.residential) return LUDAX_GATEWAY.socksPorts.residential;
  if (p.port === LUDAX_GATEWAY.ports.premium) return LUDAX_GATEWAY.socksPorts.premium;
  return null;
}

/** "Use in code" snippets. The password is shown as a placeholder unless `reveal`. */
export function snippets(
  login: LudaxLogin,
  server: { host: string; port: number },
  reveal = false,
  protocol: LudaxProtocol = 'http',
): { curl: string; python: string; node: string } {
  const pass = reveal ? login.password : '<PASSWORD>';
  const scheme = protocol === 'socks5' ? 'socks5h' : 'http';
  const url = `${scheme}://${encodeURIComponent(login.username)}:${encodeURIComponent(pass)}@${server.host}:${server.port}`;
  if (protocol === 'socks5')
    return {
      curl: `curl -x "${url}" https://api.ludaxproxy.com/whoami`,
      python: `# pip install "requests[socks]"\nimport requests\nproxy = "${url}"\nprint(requests.get("https://api.ludaxproxy.com/whoami", proxies={"http": proxy, "https": proxy}).json())`,
      node: `// npm i socks-proxy-agent\nimport { SocksProxyAgent } from "socks-proxy-agent";\nimport https from "node:https";\nconst agent = new SocksProxyAgent("${url}");\nhttps.get("https://api.ludaxproxy.com/whoami", { agent }, (res) => res.pipe(process.stdout));`,
    };
  return {
    curl: `curl -x "${url}" https://api.ludaxproxy.com/whoami`,
    python: `import requests\nproxy = "${url}"\nprint(requests.get("https://api.ludaxproxy.com/whoami", proxies={"http": proxy, "https": proxy}).json())`,
    node: `// npm i undici\nimport { ProxyAgent, fetch } from "undici";\nconst dispatcher = new ProxyAgent("${url}");\nconsole.log(await (await fetch("https://api.ludaxproxy.com/whoami", { dispatcher })).json());`,
  };
}
