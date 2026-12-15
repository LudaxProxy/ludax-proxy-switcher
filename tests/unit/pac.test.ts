import { describe, expect, it } from 'vitest';
import { buildConfig, buildRouting, DEFAULT_BYPASS, HOLD, proxyToken, routeFor, ruleError, serversInUse, wildcardSource, type Route } from '../../src/lib/pac';
import type { Profile, ServerProfile, SwitchProfile } from '../../src/lib/model';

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

/** Runs a generated PAC the way Chrome does: FindProxyForURL(url, host). */
function run(config: ReturnType<typeof buildConfig>, host: string): string {
  if (config.mode !== 'pac_script' || !config.pacScript.data) throw new Error('not a PAC data config');
  const fn = new Function(`${config.pacScript.data}\nreturn FindProxyForURL;`)() as (u: string, h: string) => string;
  return fn(`https://${host}/`, host);
}

describe('proxyToken', () => {
  it('maps schemes to PAC keywords', () => {
    expect(proxyToken(server())).toBe('PROXY proxy.example:8080');
    expect(proxyToken(server({ scheme: 'https' }))).toBe('HTTPS proxy.example:8080');
    expect(proxyToken(server({ scheme: 'socks4' }))).toBe('SOCKS proxy.example:8080');
    expect(proxyToken(server({ scheme: 'socks5', host: '2001:db8::1' }))).toBe('SOCKS5 [2001:db8::1]:8080');
  });
});

describe('wildcardSource', () => {
  const m = (pattern: string, host: string) => new RegExp(wildcardSource(pattern), 'i').test(host);
  it('domain and *.domain match the domain and subdomains', () => {
    expect(m('example.com', 'example.com')).toBe(true);
    expect(m('example.com', 'a.b.example.com')).toBe(true);
    expect(m('example.com', 'notexample.com')).toBe(false);
    expect(m('*.example.com', 'example.com')).toBe(true);
    expect(m('*.example.com', 'x.example.com')).toBe(true);
  });
  it('globs', () => {
    expect(m('10.*', '10.1.2.3')).toBe(true);
    expect(m('cdn?.site.io', 'cdn1.site.io')).toBe(true);
    expect(m('cdn?.site.io', 'cdn12.site.io')).toBe(false);
  });
  it('ignores a scheme and path', () => {
    expect(m('https://example.com/path', 'www.example.com')).toBe(true);
  });
});

describe('buildConfig', () => {
  it('direct and system', () => {
    expect(buildConfig({ mode: 'direct', profiles: [] })).toEqual({ mode: 'direct' });
    expect(buildConfig({ mode: 'system', profiles: [] })).toEqual({ mode: 'system' });
  });

  it('server profile: proxy, with bypass, mandatory PAC, never "; DIRECT"', () => {
    const p = server({ bypass: [...DEFAULT_BYPASS, '*.internal.test', '192.168.0.0/16'] });
    const cfg = buildConfig({ mode: 'p1', profiles: [p] });
    expect(cfg.mode === 'pac_script' && cfg.pacScript.mandatory).toBe(true);
    expect(run(cfg, 'example.com')).toBe('PROXY proxy.example:8080');
    expect(run(cfg, 'localhost')).toBe('DIRECT');
    expect(run(cfg, 'intranet')).toBe('DIRECT');
    expect(run(cfg, 'a.internal.test')).toBe('DIRECT');
    expect(run(cfg, '192.168.4.20')).toBe('DIRECT');
    expect(run(cfg, '192.169.4.20')).toBe('PROXY proxy.example:8080');
    expect(run(cfg, '[::1]')).toBe('DIRECT');
    expect(cfg.mode === 'pac_script' && cfg.pacScript.data).not.toMatch(/;\s*DIRECT/);
  });

  it('pac profile: url, mandatory', () => {
    const cfg = buildConfig({ mode: 'u', profiles: [{ id: 'u', kind: 'pac', name: 'P', color: '#000000', url: 'https://x.test/p.pac' }] });
    expect(cfg).toEqual({ mode: 'pac_script', pacScript: { url: 'https://x.test/p.pac', mandatory: true } });
  });

  it('unknown profile id falls to direct only as a base mode with no traffic change', () => {
    expect(buildConfig({ mode: 'gone', profiles: [] })).toEqual({ mode: 'direct' });
  });

  it('switch profile: rules in order, regex, disabled rules, missing targets are blocked', () => {
    const a = server({ id: 'a', host: 'a.proxy', port: 1 });
    const b = server({ id: 'b', host: 'b.proxy', port: 2, scheme: 'socks5' });
    const sw: SwitchProfile = {
      id: 's',
      kind: 'switch',
      name: 'Auto',
      color: '#8b5cf6',
      fallback: 'b',
      rules: [
        { id: 'r1', type: 'wildcard', pattern: 'local.test', target: 'direct', enabled: true },
        { id: 'r2', type: 'wildcard', pattern: '*.shop.test', target: 'a', enabled: true },
        { id: 'r3', type: 'regex', pattern: '^api\\d+\\.x\\.test$', target: 'a', enabled: true },
        { id: 'r4', type: 'wildcard', pattern: 'off.test', target: 'a', enabled: false },
        { id: 'r5', type: 'wildcard', pattern: 'lost.test', target: 'missing', enabled: true },
        { id: 'r6', type: 'regex', pattern: '([', target: 'a', enabled: true },
      ],
    };
    const profiles: Profile[] = [a, b, sw];
    const cfg = buildConfig({ mode: 's', profiles });
    expect(run(cfg, 'local.test')).toBe('DIRECT');
    expect(run(cfg, 'www.shop.test')).toBe('PROXY a.proxy:1');
    expect(run(cfg, 'api12.x.test')).toBe('PROXY a.proxy:1');
    expect(run(cfg, 'off.test')).toBe('SOCKS5 b.proxy:2');
    expect(run(cfg, 'lost.test')).toBe(HOLD);
    expect(run(cfg, 'anything.test')).toBe('SOCKS5 b.proxy:2');
    expect(run(cfg, 'localhost')).toBe('DIRECT');
    expect(serversInUse('s', profiles).map((p) => p.id).sort()).toEqual(['a', 'b']);
  });

  it('switch with a missing fallback blocks, never direct', () => {
    const sw: SwitchProfile = { id: 's', kind: 'switch', name: 'S', color: '#8b5cf6', fallback: 'missing', rules: [] };
    expect(run(buildConfig({ mode: 's', profiles: [sw] }), 'x.test')).toBe(HOLD);
  });

  it('patterns cannot inject code', () => {
    const sw: SwitchProfile = {
      id: 's', kind: 'switch', name: 'S', color: '#8b5cf6', fallback: 'direct',
      rules: [{ id: 'r', type: 'regex', pattern: '"); return "PROXY evil:1"; ("', target: 'direct', enabled: true }],
    };
    expect(run(buildConfig({ mode: 's', profiles: [sw] }), 'x.test')).toBe('DIRECT');
  });

  describe('tester overlay', () => {
    const t = server({ id: 't', host: 'tested.proxy', port: 9000 });
    it('only the test host goes through the tested proxy; the rest keeps the user mode', () => {
      const p = server();
      const cfg = buildConfig({ mode: 'p1', profiles: [p, t], overlay: { host: 'api.ludaxproxy.com', via: t } });
      expect(run(cfg, 'api.ludaxproxy.com')).toBe('PROXY tested.proxy:9000');
      expect(run(cfg, 'example.com')).toBe('PROXY proxy.example:8080');
    });
    it('direct base: others direct', () => {
      const cfg = buildConfig({ mode: 'direct', profiles: [t], overlay: { host: 'api.ludaxproxy.com', via: t } });
      expect(run(cfg, 'example.com')).toBe('DIRECT');
    });
    it('system or PAC-url base: others are held, never sent direct', () => {
      const cfg = buildConfig({ mode: 'system', profiles: [t], overlay: { host: 'api.ludaxproxy.com', via: t } });
      expect(run(cfg, 'example.com')).toBe(HOLD);
      expect(run(cfg, 'api.ludaxproxy.com')).toBe('PROXY tested.proxy:9000');
    });
  });
});

describe('ruleError', () => {
  it('flags empty and invalid regex', () => {
    expect(ruleError({ type: 'regex', pattern: '([' })).toBe('regex');
    expect(ruleError({ type: 'wildcard', pattern: ' ' })).toBe('empty');
    expect(ruleError({ type: 'wildcard', pattern: 'a.test' })).toBeNull();
  });
});

describe('routeFor (Firefox) agrees with the PAC (Chrome)', () => {
  const token = (r: Route) => (r.kind === 'direct' ? 'DIRECT' : r.kind === 'hold' ? HOLD : proxyToken(r.server));
  const a = server({ id: 'a', host: 'a.proxy', port: 1, bypass: [...DEFAULT_BYPASS, '*.intra', '10.0.0.0/8'] });
  const b = server({ id: 'b', scheme: 'socks5', host: '2001:db8::1', port: 2 });
  const t = server({ id: 't', host: 'tested.proxy', port: 9000 });
  const sw: SwitchProfile = {
    id: 's', kind: 'switch', name: 'S', color: '#8b5cf6', fallback: 'a',
    rules: [
      { id: 'r1', type: 'wildcard', pattern: '*.video.test', target: 'b', enabled: true },
      { id: 'r2', type: 'regex', pattern: '^bank\.', target: 'direct', enabled: true },
      { id: 'r3', type: 'wildcard', pattern: 'gone.test', target: 'missing', enabled: true },
      { id: 'r4', type: 'wildcard', pattern: 'off.test', target: 'b', enabled: false },
    ],
  };
  const pacOnly: Profile = { id: 'pu', kind: 'pac', name: 'P', color: '#8b5cf6', url: 'https://x.test/p.pac' } as Profile;
  const profiles: Profile[] = [a, b, t, sw, pacOnly];
  const hosts = ['example.com', 'cdn.video.test', 'video.test', 'bank.test', 'gone.test', 'off.test', 'printer', 'x.intra',
    '10.2.3.4', '11.2.3.4', 'localhost', '[::1]', 'api.ludaxproxy.com', 'API.LudaxProxy.com'];
  const cases: [string, Parameters<typeof buildConfig>[0]][] = [
    ['server', { mode: 'a', profiles }],
    ['switch', { mode: 's', profiles }],
    ['switch + overlay', { mode: 's', profiles, overlay: { host: 'api.ludaxproxy.com', via: t } }],
    ['direct + overlay', { mode: 'direct', profiles, overlay: { host: 'api.ludaxproxy.com', via: t } }],
    ['system + overlay', { mode: 'system', profiles, overlay: { host: 'api.ludaxproxy.com', via: t } }],
    ['pac url + overlay', { mode: 'pu', profiles, overlay: { host: 'api.ludaxproxy.com', via: t } }],
  ];
  for (const [name, input] of cases) {
    it(name, () => {
      const routing = buildRouting(input);
      if (routing.kind !== 'plan') throw new Error('expected a plan');
      for (const h of hosts) expect(token(routeFor(routing.plan, h)), h).toBe(run(buildConfig(input), h));
    });
  }
  it('modes without a plan', () => {
    expect(buildRouting({ mode: 'direct', profiles })).toEqual({ kind: 'direct' });
    expect(buildRouting({ mode: 'system', profiles })).toEqual({ kind: 'system' });
    expect(buildRouting({ mode: 'pu', profiles })).toEqual({ kind: 'pac_url', url: 'https://x.test/p.pac' });
    expect(buildRouting({ mode: 'nope', profiles })).toEqual({ kind: 'direct' });
  });
});
