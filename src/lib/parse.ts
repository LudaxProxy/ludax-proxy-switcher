/**
 * Proxy lines as people paste them: `host:port`, `host:port:user:pass`, `user:pass@host:port`,
 * each optionally with `http:// https:// socks4:// socks5://` in front. The same formats the
 * Ludax dashboard accepts. Blank lines, `#` comments and CSV header rows are skipped.
 */
import { HOST_RE, SCHEMES, type Scheme } from './model';

export type ParsedProxy = {
  scheme: Scheme;
  host: string;
  port: number;
  username: string;
  password: string;
};

export type ParseResult = { ok: ParsedProxy[]; bad: { line: number; text: string }[] };

export const MAX_IMPORT = 1000;

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parseProxyLine(input: string, fallback: Scheme = 'http'): ParsedProxy | null {
  let line = input.trim();
  if (!line) return null;
  let scheme: Scheme = fallback;
  const m = line.match(/^([a-z0-9]+):\/\//i);
  if (m) {
    const s = m[1]!.toLowerCase();
    const mapped = s === 'socks' ? 'socks5' : s;
    if (!(SCHEMES as readonly string[]).includes(mapped)) return null;
    scheme = mapped as Scheme;
    line = line.slice(m[0].length);
  }
  line = line.replace(/\/+$/, '');
  let host = '';
  let portText = '';
  let username = '';
  let password = '';
  const at = line.lastIndexOf('@');
  if (at >= 0) {
    const creds = line.slice(0, at);
    const server = line.slice(at + 1);
    const colon = creds.indexOf(':');
    username = decode(colon >= 0 ? creds.slice(0, colon) : creds);
    password = decode(colon >= 0 ? creds.slice(colon + 1) : '');
    const hp = splitHostPort(server);
    if (!hp) {
      // host:port@user:pass (some vendors' export)
      const alt = splitHostPort(creds);
      if (!alt) return null;
      const c2 = server.indexOf(':');
      username = decode(c2 >= 0 ? server.slice(0, c2) : server);
      password = decode(c2 >= 0 ? server.slice(c2 + 1) : '');
      [host, portText] = alt;
    } else [host, portText] = hp;
  } else if (line.startsWith('[')) {
    const end = line.indexOf(']');
    if (end < 0) return null;
    host = line.slice(0, end + 1);
    const rest = line.slice(end + 2).split(':');
    if (line[end + 1] !== ':') return null;
    portText = rest[0] ?? '';
    if (rest.length >= 3) {
      username = rest[1]!;
      password = rest.slice(2).join(':');
    } else if (rest.length !== 1) return null;
  } else {
    const parts = line.split(':');
    if (parts.length === 2) [host, portText] = parts as [string, string];
    else if (parts.length >= 4) {
      host = parts[0]!;
      portText = parts[1]!;
      username = parts[2]!;
      password = parts.slice(3).join(':');
    } else return null;
  }
  if (!HOST_RE.test(host) || host.length > 253) return null;
  if (!/^\d{1,5}$/.test(portText)) return null;
  const port = Number(portText);
  if (port < 1 || port > 65535) return null;
  if (username.length > 512 || password.length > 512) return null;
  return { scheme, host: host.replace(/^\[|\]$/g, ''), port, username, password };
}

function splitHostPort(s: string): [string, string] | null {
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end < 0 || s[end + 1] !== ':') return null;
    return [s.slice(0, end + 1), s.slice(end + 2)];
  }
  const parts = s.split(':');
  if (parts.length !== 2) return null;
  if (!HOST_RE.test(parts[0]!) || !/^\d{1,5}$/.test(parts[1]!)) return null;
  return [parts[0]!, parts[1]!];
}

export function parseProxyList(text: string, fallback: Scheme = 'http'): ParseResult {
  const ok: ParsedProxy[] = [];
  const bad: ParseResult['bad'] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    const first = raw.trim().split(/[,;\t]/)[0]!.trim();
    if (!first || first.startsWith('#') || /^(proxy|host|ip|address)\b/i.test(first)) return;
    if (ok.length >= MAX_IMPORT) return;
    const parsed = parseProxyLine(first, fallback);
    if (parsed) ok.push(parsed);
    else bad.push({ line: i + 1, text: first.slice(0, 120) });
  });
  return { ok, bad };
}

/** For display: the line with its password replaced. */
export function maskedLine(p: ParsedProxy): string {
  const creds = p.username ? `${p.username}:${p.password ? '••••' : ''}@` : '';
  const host = p.host.includes(':') ? `[${p.host}]` : p.host;
  return `${p.scheme}://${creds}${host}:${p.port}`;
}
