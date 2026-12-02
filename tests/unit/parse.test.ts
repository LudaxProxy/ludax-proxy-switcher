import { describe, expect, it } from 'vitest';
import { maskedLine, parseProxyLine, parseProxyList } from '../../src/lib/parse';

describe('parseProxyLine', () => {
  it.each([
    ['1.2.3.4:8080', { scheme: 'http', host: '1.2.3.4', port: 8080, username: '', password: '' }],
    ['proxy.example.com:3128:bob:s3cret', { scheme: 'http', host: 'proxy.example.com', port: 3128, username: 'bob', password: 's3cret' }],
    ['bob:s3cret@proxy.example.com:3128', { scheme: 'http', host: 'proxy.example.com', port: 3128, username: 'bob', password: 's3cret' }],
    ['socks5://10.0.0.1:1080', { scheme: 'socks5', host: '10.0.0.1', port: 1080, username: '', password: '' }],
    ['https://u:p@secure.example.com:443/', { scheme: 'https', host: 'secure.example.com', port: 443, username: 'u', password: 'p' }],
    ['socks://h.example:1080', { scheme: 'socks5', host: 'h.example', port: 1080, username: '', password: '' }],
    ['gw.ludaxproxy.com:7777:resi-lx_abc:pass-session-ab12-time-10-country-us', {
      scheme: 'http', host: 'gw.ludaxproxy.com', port: 7777, username: 'resi-lx_abc', password: 'pass-session-ab12-time-10-country-us',
    }],
    ['user:p%40ss@h.example:80', { scheme: 'http', host: 'h.example', port: 80, username: 'user', password: 'p@ss' }],
    ['[2001:db8::1]:8080', { scheme: 'http', host: '2001:db8::1', port: 8080, username: '', password: '' }],
    ['[2001:db8::1]:8080:u:p', { scheme: 'http', host: '2001:db8::1', port: 8080, username: 'u', password: 'p' }],
    ['h.example:8080@u:p', { scheme: 'http', host: 'h.example', port: 8080, username: 'u', password: 'p' }],
  ])('%s', (line, expected) => {
    expect(parseProxyLine(line)).toEqual(expected);
  });

  it.each(['', 'nohost', 'h.example:99999', 'h.example:0', 'ftp://h.example:21', 'h.example:80:onlyuser', 'bad host:80', '-bad.example:80'])(
    'rejects %j',
    (line) => {
      expect(parseProxyLine(line)).toBeNull();
    },
  );

  it('uses the fallback scheme', () => {
    expect(parseProxyLine('h.example:1080', 'socks5')?.scheme).toBe('socks5');
  });
});

describe('parseProxyList', () => {
  it('skips comments, headers, blanks and reports bad lines', () => {
    const r = parseProxyList('proxy,country\n# c\n\n1.2.3.4:80,US\nnope\r\nu:p@h.example:81');
    expect(r.ok.map((p) => p.port)).toEqual([80, 81]);
    expect(r.bad).toEqual([{ line: 5, text: 'nope' }]);
  });
});

describe('maskedLine', () => {
  it('hides the password', () => {
    expect(maskedLine({ scheme: 'http', host: 'h', port: 1, username: 'u', password: 'p' })).toBe('http://u:••••@h:1');
    expect(maskedLine({ scheme: 'socks5', host: '::1', port: 9, username: '', password: '' })).toBe('socks5://[::1]:9');
  });
});
