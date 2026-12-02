/**
 * Connection diagnostics. The only Ludax endpoint the extension calls is the existing public
 * `https://api.ludaxproxy.com/whoami` (no login, CORS open). Its `debug` block (JA4, HTTP/2)
 * depends on a server setting and may disappear; everything here treats it as optional.
 * When whoami fails, IP and country come from Cloudflare's public trace endpoint instead.
 * No credentials are ever sent to either: the request goes through the browser's proxy,
 * which carries the proxy login itself.
 */
import { z } from 'zod';
import { parsePublicIp } from './ip';

export const WHOAMI_URL = 'https://api.ludaxproxy.com/whoami?full=1';
export const WHOAMI_HOST = 'api.ludaxproxy.com';
export const TRACE_URL = 'https://1.1.1.1/cdn-cgi/trace';

const Whoami = z.object({
  ip: z.string().max(64),
  country: z.string().max(80).nullable().optional(),
  type: z.string().max(20).nullable().optional(),
  tls_profile: z.string().max(80).nullable().optional(),
  latency_ms: z.number().nullable().optional(),
  debug: z
    .object({
      ja4: z.string().max(80).nullable().optional(),
      h2: z.string().max(400).nullable().optional(),
      tls_version: z.string().max(20).nullable().optional(),
      alpn: z.string().max(20).nullable().optional(),
      http_version: z.string().max(20).nullable().optional(),
      country_code: z.string().max(2).nullable().optional(),
      asn: z.number().nullable().optional(),
      as_org: z.string().max(200).nullable().optional(),
      user_agent: z.string().max(1000).nullable().optional(),
    })
    .partial()
    .nullable()
    .optional(),
});

export type IpType = 'residential' | 'datacenter' | 'mobile' | 'unknown';

export type Identity = {
  source: 'whoami' | 'trace';
  ip: string;
  family: 4 | 6;
  country: string | null;
  countryCode: string | null;
  type: IpType | null;
  asn: number | null;
  asOrg: string | null;
  /** Round trip measured by the extension (ms). */
  rttMs: number;
  /** TLS handshake latency whoami measured (ms). */
  serverLatencyMs: number | null;
  ja4: string | null;
  h2: string | null;
  tlsVersion: string | null;
  httpVersion: string | null;
  tlsProfile: string | null;
  userAgent: string | null;
  checkedAt: number;
};

export type CheckError = {
  error: 'timeout' | 'network' | 'proxy' | 'bad_response' | 'rate_limited' | 'busy' | 'not_found' | 'auth';
  /** Chrome's network error for the failed request (e.g. ERR_TUNNEL_CONNECTION_FAILED), or the
   *  proxy server whose login was refused (for 'auth'). */
  detail?: string;
};

const TYPES: IpType[] = ['residential', 'datacenter', 'mobile', 'unknown'];

export function parseWhoami(body: unknown, rttMs: number, now = Date.now()): Identity | null {
  const parsed = Whoami.safeParse(body);
  if (!parsed.success) return null;
  const w = parsed.data;
  const ip = parsePublicIp(w.ip);
  if (!ip) return null;
  const d = w.debug ?? {};
  const type = (TYPES as string[]).includes(w.type ?? '') ? (w.type as IpType) : null;
  const cc = d.country_code && /^[A-Z]{2}$/i.test(d.country_code) ? d.country_code.toUpperCase() : null;
  return {
    source: 'whoami',
    ip: ip.text,
    family: ip.family,
    country: w.country ?? null,
    countryCode: cc,
    type,
    asn: d.asn ?? null,
    asOrg: d.as_org ?? null,
    rttMs,
    serverLatencyMs: w.latency_ms ?? null,
    ja4: d.ja4 ?? null,
    h2: d.h2 ?? null,
    tlsVersion: d.tls_version ?? null,
    httpVersion: d.http_version ?? null,
    tlsProfile: w.tls_profile ?? null,
    userAgent: d.user_agent ?? null,
    checkedAt: now,
  };
}

export function parseTrace(text: string, rttMs: number, now = Date.now()): Identity | null {
  const fields = Object.fromEntries(
    text
      .split('\n')
      .map((l) => l.trim().split('='))
      .filter((kv) => kv.length === 2) as [string, string][],
  );
  const ip = parsePublicIp(fields.ip ?? '');
  if (!ip) return null;
  const cc = /^[A-Z]{2}$/.test(fields.loc ?? '') && fields.loc !== 'XX' ? fields.loc! : null;
  return {
    source: 'trace',
    ip: ip.text,
    family: ip.family,
    country: null,
    countryCode: cc,
    type: null,
    asn: null,
    asOrg: null,
    rttMs,
    serverLatencyMs: null,
    ja4: null,
    h2: null,
    tlsVersion: null,
    httpVersion: null,
    tlsProfile: null,
    userAgent: null,
    checkedAt: now,
  };
}

async function timed(url: string, timeoutMs: number, send: typeof fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await send(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    return { res, rtt: Math.round(performance.now() - start) };
  } finally {
    clearTimeout(timer);
  }
}

/** Checks the current connection. Falls back to the trace endpoint when `fallback`. */
export async function checkIdentity(
  { timeoutMs = 12_000, fallback = true, send = fetch }: { timeoutMs?: number; fallback?: boolean; send?: typeof fetch } = {},
): Promise<Identity | CheckError> {
  let failure: CheckError = { error: 'network' };
  try {
    const { res, rtt } = await timed(WHOAMI_URL, timeoutMs, send);
    if (res.status === 429) failure = { error: 'rate_limited' };
    else if (res.ok) {
      const id = parseWhoami(await res.json(), rtt);
      if (id) return id;
      failure = { error: 'bad_response' };
    } else failure = { error: res.status === 407 || res.status === 502 ? 'proxy' : 'bad_response' };
  } catch (e) {
    failure = { error: (e as Error)?.name === 'AbortError' ? 'timeout' : 'network' };
  }
  if (!fallback || failure.error === 'timeout') return failure;
  try {
    const { res, rtt } = await timed(TRACE_URL, timeoutMs, send);
    if (res.ok) {
      const id = parseTrace(await res.text(), rtt);
      if (id) return id;
    }
  } catch {
    /* keep the first failure */
  }
  return failure;
}

export function isError(x: Identity | CheckError): x is CheckError {
  return 'error' in x;
}
