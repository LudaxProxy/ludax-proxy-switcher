import { describe, expect, it } from 'vitest';
import { basicAuth, chromeCode, infoFor, proxyInfo } from '../../src/lib/firefox-proxy';
import { DEFAULT_BYPASS } from '../../src/lib/pac';
import type { ServerProfile } from '../../src/lib/model';

const server = (over: Partial<ServerProfile> = {}): ServerProfile => ({
  id: 'p1',
  kind: 'server',
  name: 'One',
  color: '#8b5cf6',
  scheme: 'http',
  host: 'proxy.example',
  port: 8080,
  bypass: [...DEFAULT_BYPASS],
  ...over,
});

describe('proxyInfo', () => {
  it('maps schemes to Firefox proxy types', () => {
    expect(proxyInfo(server(), {})).toEqual({ type: 'http', host: 'proxy.example', port: 8080 });
    expect(proxyInfo(server({ scheme: 'https' }), {}).type).toBe('https');
    expect(proxyInfo(server({ scheme: 'socks4' }), {})).toMatchObject({ type: 'socks4', proxyDNS: true });
    expect(proxyInfo(server({ scheme: 'socks5', host: '[2001:db8::1]' }), {})).toMatchObject({ type: 'socks', host: '2001:db8::1', proxyDNS: true });
  });
  it('sends HTTPS proxy logins up front, SOCKS5 logins in the proxy info, HTTP ones on request', () => {
    const login = { p1: { username: 'user-country-de', password: 'pä:ss' } };
    expect(proxyInfo(server({ scheme: 'https' }), login).proxyAuthorizationHeader).toBe(basicAuth(login.p1));
    expect(proxyInfo(server(), login).proxyAuthorizationHeader).toBeUndefined();
    expect(proxyInfo(server({ scheme: 'socks5' }), login)).toMatchObject({ username: 'user-country-de', password: 'pä:ss' });
    expect(proxyInfo(server({ scheme: 'socks4' }), login).username).toBeUndefined();
  });
  it('basic auth is UTF-8', () => {
    expect(basicAuth({ username: 'a', password: 'é' })).toBe('Basic ' + Buffer.from('a:é', 'utf8').toString('base64'));
  });
  it('held requests go to a closed local port, never direct', () => {
    expect(infoFor({ kind: 'hold' }, {})).toEqual({ type: 'http', host: '127.0.0.1', port: 9 });
    expect(infoFor({ kind: 'direct' }, {})).toEqual({ type: 'direct' });
  });
});

describe('LudaxProxy gateway on Firefox', () => {
  const login = { p1: { username: 'resi-abc', password: 'pw-country-de' } };
  it('a Ludax HTTP profile on a default port goes over SOCKS5 with its login', () => {
    expect(proxyInfo(server({ host: 'gw.ludaxproxy.com', port: 7777 }), login)).toEqual({
      type: 'socks', host: 'gw.ludaxproxy.com', port: 7575, proxyDNS: true, username: 'resi-abc', password: 'pw-country-de',
    });
    expect(proxyInfo(server({ host: 'gw.ludaxproxy.com', port: 8080 }), login).port).toBe(1080);
  });
  it('custom ports, other hosts and profiles without a login stay as they are', () => {
    expect(proxyInfo(server({ host: 'gw.ludaxproxy.com', port: 9999 }), login)).toMatchObject({ type: 'http', port: 9999 });
    expect(proxyInfo(server({ host: 'proxy.example', port: 7777 }), login)).toMatchObject({ type: 'http', port: 7777 });
    expect(proxyInfo(server({ host: 'gw.ludaxproxy.com', port: 7777 }), {})).toMatchObject({ type: 'http', port: 7777 });
  });
});

describe('chromeCode', () => {
  it('maps Firefox proxy errors to the Chrome codes the engine knows', () => {
    expect(chromeCode('NS_ERROR_PROXY_CONNECTION_REFUSED')).toBe('ERR_PROXY_CONNECTION_FAILED');
    expect(chromeCode('NS_ERROR_UNKNOWN_PROXY_HOST')).toBe('ERR_PROXY_CONNECTION_FAILED');
    expect(chromeCode('NS_ERROR_PROXY_AUTHENTICATION_FAILED')).toBe('ERR_PROXY_AUTH_UNSUPPORTED');
    expect(chromeCode('NS_ERROR_PROXY_BAD_GATEWAY')).toBe('ERR_TUNNEL_CONNECTION_FAILED');
    expect(chromeCode('NS_ERROR_PROXY_FORBIDDEN')).toBe('ERR_TUNNEL_CONNECTION_FAILED');
    expect(chromeCode('NS_ERROR_NET_RESET')).toBe('NS_ERROR_NET_RESET');
    expect(chromeCode('net::ERR_TUNNEL_CONNECTION_FAILED')).toBe('ERR_TUNNEL_CONNECTION_FAILED');
  });
});
