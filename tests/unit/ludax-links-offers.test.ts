import { describe, expect, it } from 'vitest';
import { cleanBaseUser, fixLudaxPorts, ludaxLogin, ludaxProblem, normalizeCity, snippets } from '../../src/lib/ludax-format';
import { PAGES, SITE, siteUrl } from '../../src/lib/links';
import { OFFER_CODE, pickOffer, type OfferState } from '../../src/lib/offers';

const base = {
  product: 'residential' as const,
  baseUser: 'lx_ab12cd34ef',
  basePassword: '0123456789abcdef',
  country: '',
  state: '',
  city: '',
  sticky: false,
  minutes: 30,
  session: '',
};

describe('ludax format (mirrors the dashboard Generate tool)', () => {
  it('plain residential', () => {
    expect(ludaxLogin(base)).toEqual({ username: 'resi-lx_ab12cd34ef', password: '0123456789abcdef' });
  });
  it('premium with session and location', () => {
    expect(
      ludaxLogin({ ...base, product: 'premium', sticky: true, session: 'a1b2c3d4', minutes: 30, country: 'US', state: 'New York', city: 'New York' }),
    ).toEqual({
      username: 'premium-lx_ab12cd34ef',
      password: '0123456789abcdef-session-a1b2c3d4-time-30-country-us-state-newyork-city-new_york',
    });
  });
  it('premium city needs a state', () => {
    expect(ludaxProblem({ ...base, product: 'premium', country: 'us', city: 'boston' })).toBe('city_needs_state');
    expect(ludaxLogin({ ...base, product: 'premium', country: 'us', city: 'boston' }).password).toBe('0123456789abcdef-country-us');
  });
  it('cleans pasted prefixes and targeting', () => {
    expect(cleanBaseUser('resi-lx_ab12cd34ef')).toBe('lx_ab12cd34ef');
    expect(ludaxLogin({ ...base, basePassword: '0123456789abcdef-country-de' }).password).toBe('0123456789abcdef');
    expect(normalizeCity(' San Francisco ')).toBe('san_francisco');
  });
  it('clamps minutes and makes a session when missing', () => {
    const p = ludaxLogin({ ...base, sticky: true, minutes: 5000 }).password;
    expect(p).toMatch(/^0123456789abcdef-session-[0-9a-f]{8}-time-1000$/);
  });
  it('SOCKS5 snippets use socks5h', () => {
    const s = snippets({ username: 'resi-x', password: 'secret' }, { host: 'gw.ludaxproxy.com', port: 7575 }, false, 'socks5');
    expect(s.curl).toContain('socks5h://resi-x:%3CPASSWORD%3E@gw.ludaxproxy.com:7575');
    expect(s.node).toContain('SocksProxyAgent');
  });
  it('moves profiles on the old default ports to the current gateways only', () => {
    const meta = { country: '', state: '', city: '', sticky: false, minutes: 30, session: '' };
    const p = (id: string, product: 'residential' | 'premium', port: number, host = 'gw.ludaxproxy.com') =>
      ({ id, kind: 'server', host, port, ludax: { product, ...meta } });
    const fixed = fixLudaxPorts([p('a', 'residential', 8080), p('b', 'premium', 7777), p('c', 'residential', 9000), p('d', 'residential', 8080, 'other.example')]);
    expect(fixed?.map((x) => x.port)).toEqual([7777, 8080, 9000, 8080]);
    expect(fixLudaxPorts([p('a', 'residential', 7777)])).toBeNull();
  });
  it('premium device targeting goes last, only for premium', () => {
    const prem = { ...base, product: 'premium' as const, country: 'us', state: 'california', device: 'ios' };
    expect(ludaxLogin(prem).password).toBe('0123456789abcdef-country-us-state-california-os-ios');
    expect(ludaxLogin({ ...prem, product: 'residential' }).password).not.toContain('-os-');
  });
  it('premium network (ASN) goes after the city and before the device, as the gateway reads it', () => {
    const prem = { ...base, product: 'premium' as const, country: 'us', state: 'illinois', city: 'chicago', asn: '7922', device: 'android' };
    expect(ludaxLogin(prem).password).toBe('0123456789abcdef-country-us-state-illinois-city-chicago-asn-7922-os-android');
    expect(ludaxLogin({ ...prem, product: 'residential' }).password).not.toContain('-asn-');
    expect(ludaxLogin({ ...prem, asn: 'AS7922' }).password).not.toContain('-asn-');
  });
  it('snippets hide the password unless revealed', () => {
    const s = snippets({ username: 'resi-x', password: 'secret' }, { host: 'gw.ludaxproxy.com', port: 7777 });
    expect(s.curl).not.toContain('secret');
    expect(snippets({ username: 'resi-x', password: 'secret' }, { host: 'gw.ludaxproxy.com', port: 7777 }, true).curl).toContain('secret');
  });
});

describe('links', () => {
  it('only verified pages, always with UTM', () => {
    for (const page of Object.keys(PAGES) as (keyof typeof PAGES)[]) {
      const url = new URL(siteUrl(page, 'test'));
      expect(url.origin).toBe(SITE);
      expect(url.searchParams.get('utm_source')).toBe('chrome_extension');
      expect(url.searchParams.get('utm_medium')).toBe('extension');
      expect(url.searchParams.get('utm_campaign')).toBe('test');
      expect(url.searchParams.get('ref')).toBe('EXTENSION10');
    }
  });
  it('adds ref only with a valid code', () => {
    expect(new URL(siteUrl('pricing', 'x', 'OWNERCODE')).searchParams.get('ref')).toBe('OWNERCODE');
    expect(new URL(siteUrl('pricing', 'x', 'bad code')).searchParams.has('ref')).toBe(false);
    expect(new URL(siteUrl('pricing', 'x', '')).searchParams.has('ref')).toBe(false);
  });
});

describe('offers', () => {
  const state: OfferState = {
    hideOffers: false, usingLudax: false, seen: {}, installedAt: 0, switches: 0, ratedOrDeclined: false, storeUrlKnown: false,
  };
  const now = 10 * 86_400_000;
  it('discount code is the owner-confirmed EXTENSION10', () => {
    expect(OFFER_CODE).toBe('EXTENSION10');
  });
  it('datacenter offer, capped weekly, hidden by setting or Ludax users', () => {
    const sig = { viaProxy: true, ipType: 'datacenter' as const, webrtcLeak: false, lastCheckOk: true };
    expect(pickOffer(state, sig, now)).toBe('datacenter');
    expect(pickOffer({ ...state, seen: { datacenter: now - 86_400_000 } }, sig, now)).toBeNull();
    expect(pickOffer({ ...state, hideOffers: true }, sig, now)).toBeNull();
    expect(pickOffer({ ...state, usingLudax: true }, sig, now)).toBeNull();
    expect(pickOffer(state, { ...sig, viaProxy: false }, now)).toBeNull();
  });
  it('rate prompt only when the store url is known, once', () => {
    const s = { ...state, installedAt: 0, switches: 12 };
    const sig = { viaProxy: false, webrtcLeak: false, lastCheckOk: true };
    expect(pickOffer(s, sig, now)).toBeNull();
    expect(pickOffer({ ...s, storeUrlKnown: true }, sig, now)).toBe('rate');
    expect(pickOffer({ ...s, storeUrlKnown: true, seen: { rate: 1 } }, sig, now)).toBeNull();
  });
});
