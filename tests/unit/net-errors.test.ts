import { describe, expect, it } from 'vitest';
import { explainNetError, netCause } from '../../src/lib/net-errors';

describe('net errors', () => {
  it.each([
    ['net::ERR_PROXY_CONNECTION_FAILED', 'unreachable'],
    ['ERR_TUNNEL_CONNECTION_FAILED', 'refused'],
    ['ERR_SOCKS_CONNECTION_FAILED', 'socks'],
    ['ERR_PROXY_CERTIFICATE_INVALID', 'cert'],
    ['ERR_PROXY_AUTH_UNSUPPORTED', 'auth'],
    ['ERR_SOMETHING_ELSE', 'other'],
  ])('%s -> %s', (code, cause) => {
    expect(netCause(code)).toBe(cause);
  });
  it('a refused tunnel is never called "not responding"', () => {
    const text = explainNetError('ERR_TUNNEL_CONNECTION_FAILED');
    expect(text).toMatch(/refused to open the connection/);
    expect(text).not.toMatch(/not responding/);
    expect(text).toContain('ERR_TUNNEL_CONNECTION_FAILED');
  });
});
