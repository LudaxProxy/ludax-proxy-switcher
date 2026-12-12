import { describe, expect, it } from 'vitest';
import { checkIdentity, isError, parseTrace, parseWhoami } from '../../src/lib/whoami';
import { checkTz, countryZones, zoneCountries } from '../../src/lib/tz-check';
import { autoWebrtcAction, classify, siteView, verdict } from '../../src/lib/webrtc';
import { parsePublicIp } from '../../src/lib/ip';

// The live response shape recorded in Phase 0 (2026-12-02), with documentation values.
const WHOAMI = {
  ip: '203.0.113.7',
  country: 'Germany',
  type: 'datacenter',
  tls_profile: null,
  latency_ms: 10,
  debug: {
    profile_id: null,
    same_fingerprint: [],
    ja4: 't13d2013h1_2b729b4bf6f3_e24568c0d440',
    h2: null,
    tls_version: 'TLSv1_3',
    alpn: 'http/1.1',
    http_version: 'HTTP/1.1',
    country_code: 'DE',
    asn: 24940,
    as_org: 'Hetzner Online GmbH',
    user_agent: 'curl/8.23.0',
  },
};

describe('whoami', () => {
  it('rejects a non-public ip (documentation range)', () => {
    expect(parseWhoami(WHOAMI, 50)).toBeNull();
  });
  it('parses the live shape', () => {
    const id = parseWhoami({ ...WHOAMI, ip: '88.99.12.34' }, 42, 1);
    expect(id).toMatchObject({
      source: 'whoami', ip: '88.99.12.34', family: 4, countryCode: 'DE', type: 'datacenter', asn: 24940,
      ja4: 't13d2013h1_2b729b4bf6f3_e24568c0d440', rttMs: 42, serverLatencyMs: 10,
    });
  });
  it('works without the debug block', () => {
    const id = parseWhoami({ ip: '8.8.8.8', country: 'United States', type: 'residential', latency_ms: 5 }, 1);
    expect(id?.ja4).toBeNull();
    expect(id?.countryCode).toBeNull();
    expect(id?.type).toBe('residential');
  });
  it('trace fallback', () => {
    const id = parseTrace('fl=1\nip=1.1.1.2\nloc=AU\ncolo=SYD\n', 7);
    expect(id).toMatchObject({ source: 'trace', ip: '1.1.1.2', countryCode: 'AU', type: null });
  });
  it('checkIdentity falls back to trace, and sends no credentials', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const send = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      if (url.includes('whoami')) return new Response('oops', { status: 500 });
      return new Response('ip=9.9.9.9\nloc=CH\n');
    }) as typeof fetch;
    const id = await checkIdentity({ send });
    expect(isError(id)).toBe(false);
    expect(calls).toHaveLength(2);
    for (const [, init] of calls) expect(init?.credentials).toBe('omit');
  });
  it('falls through to ipify when whoami and the trace both fail', async () => {
    const urls: string[] = [];
    const send = (async (url: string) => {
      urls.push(url);
      if (url.includes('ipify')) return new Response('{"ip":"8.8.8.8"}');
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    const id = await checkIdentity({ send });
    expect(id).toMatchObject({ source: 'ipify', ip: '8.8.8.8' });
    expect(urls.map((u) => new URL(u).host)).toEqual(['api.ludaxproxy.com', 'cloudflare.com', 'api.ipify.org']);
  });
  it('rate limit is reported', async () => {
    const send = (async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    const r = await checkIdentity({ send, fallback: false });
    expect(r).toEqual({ error: 'rate_limited' });
  });
});

describe('tz-check', () => {
  it('maps zones and links', () => {
    expect(zoneCountries('Europe/Berlin')).toContain('DE');
    expect(zoneCountries('Asia/Calcutta')).toContain('IN');
    expect(countryZones('jp')).toEqual(['Asia/Tokyo']);
  });
  it('matches and mismatches', () => {
    expect(checkTz('DE', 'Europe/Berlin', ['de-DE', 'en'])).toMatchObject({ timezone: 'ok', language: 'ok' });
    expect(checkTz('US', 'Europe/Berlin', ['de-DE'])).toMatchObject({ timezone: 'mismatch', language: 'mismatch' });
    expect(checkTz('US', 'America/New_York', ['en-GB'])).toMatchObject({ timezone: 'ok', language: 'ok' });
    expect(checkTz('US', 'Etc/UTC', ['en-US'])).toMatchObject({ timezone: 'mismatch', language: 'ok' });
    expect(checkTz(null, 'Europe/Berlin', ['de'])).toMatchObject({ timezone: 'unknown', language: 'unknown' });
    expect(checkTz('ZZ', 'Europe/Berlin', ['de'])).toMatchObject({ language: 'unknown' });
  });
});

describe('webrtc verdict', () => {
  const site = { ip: '8.8.8.8', family: 4 as const };
  it('classifies', () => {
    expect(classify('abc.local')?.kind).toBe('hidden');
    expect(classify('192.168.1.2')?.kind).toBe('local');
    expect(classify('8.8.4.4')?.kind).toBe('public');
  });
  it('verdicts', () => {
    expect(verdict({ supported: false, addresses: [] }, site)).toBe('off');
    expect(verdict({ supported: true, addresses: [] }, site)).toBe('safe');
    expect(verdict({ supported: true, addresses: [{ address: '8.8.8.8', kind: 'public', family: 4 }] }, site)).toBe('safe');
    expect(verdict({ supported: true, addresses: [{ address: '1.1.1.1', kind: 'public', family: 4 }] }, site)).toBe('leak');
    expect(verdict({ supported: true, addresses: [{ address: '2606:4700::1', kind: 'public', family: 6 }] }, site)).toBe('notice');
    expect(verdict({ supported: true, addresses: [{ address: '1.1.1.1', kind: 'public', family: 4 }] }, null)).toBe('unknown');
  });
  it('reports what websites see under Chrome’s WebRTC setting', () => {
    const raw = { supported: true, addresses: [
      { address: '1.1.1.1', kind: 'public' as const, family: 4 as const },
      { address: '192.168.1.2', kind: 'local' as const, family: 4 as const },
    ] };
    expect(verdict(siteView(raw, 'default'), site)).toBe('leak');
    expect(siteView(raw, 'default_public_interface_only').addresses).toHaveLength(1);
    expect(siteView(raw, 'disable_non_proxied_udp').addresses).toHaveLength(0);
    expect(verdict(siteView(raw, 'disable_non_proxied_udp'), site)).toBe('safe');
  });
  it('ip parsing', () => {
    expect(parsePublicIp('10.0.0.1')).toBeNull();
    expect(parsePublicIp('2001:4860:4860:0:0:0:0:8888')?.text).toBe('2001:4860:4860::8888');
  });
});

describe('automatic WebRTC protection', () => {
  const free = { value: 'default', controllable: true, ours: false } as const;
  const ours = { value: 'disable_non_proxied_udp', controllable: true, ours: true } as const;
  const other = { value: 'default', controllable: false, ours: false } as const;

  it('protects while a proxy is on', () => {
    expect(autoWebrtcAction(true, free, false)).toBe('protect');
  });
  it('does nothing when already protected', () => {
    expect(autoWebrtcAction(true, ours, true)).toBe('none');
    expect(autoWebrtcAction(true, ours, false)).toBe('none');
  });
  it('never touches a setting another extension controls', () => {
    expect(autoWebrtcAction(true, other, false)).toBe('none');
    expect(autoWebrtcAction(false, other, true)).toBe('none');
  });
  it('releases only the protection it turned on itself', () => {
    expect(autoWebrtcAction(false, ours, true)).toBe('release');
    expect(autoWebrtcAction(false, ours, false)).toBe('none');
  });
});
