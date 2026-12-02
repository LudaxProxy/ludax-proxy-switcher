import { describe, expect, it } from 'vitest';
import { exportProfiles, importProfiles, profilesFromList } from '../../src/lib/transfer';
import { importOmega, MISSING } from '../../src/lib/omega-import';
import { addSiteRule, siteHost } from '../../src/lib/site-rules';
import type { Profile } from '../../src/lib/model';
import omega from '../fixtures/switchyomega-backup.json';

const server: Profile = { id: 'a', kind: 'server', name: 'A', color: '#8b5cf6', scheme: 'http', host: 'a.test', port: 1, bypass: [] };
const sw: Profile = {
  id: 's', kind: 'switch', name: 'S', color: '#8b5cf6', fallback: 'a',
  rules: [{ id: 'r', type: 'wildcard', pattern: 'x.test', target: 'a', enabled: true }],
};

describe('export / import', () => {
  it('leaves passwords out by default', () => {
    const file = exportProfiles([server], { a: { username: 'u', password: 'p' } }, false);
    expect(JSON.stringify(file)).not.toContain('"p"');
    expect(file.secrets).toBeUndefined();
    expect(exportProfiles([server], { a: { username: 'u', password: 'p' } }, true).secrets).toEqual({ a: { username: 'u', password: 'p' } });
  });
  it('round trip gives new ids and remaps switch targets and secrets', () => {
    const file = JSON.parse(JSON.stringify(exportProfiles([server, sw], { a: { username: 'u', password: 'p' } }, true)));
    const r = importProfiles(file)!;
    const [a, s] = r.profiles;
    expect(a!.id).not.toBe('a');
    expect(s!.kind === 'switch' && s!.fallback).toBe(a!.id);
    expect(s!.kind === 'switch' && s!.rules[0]!.target).toBe(a!.id);
    expect(r.secrets[a!.id]).toEqual({ username: 'u', password: 'p' });
  });
  it('rejects other files and skips invalid profiles', () => {
    expect(importProfiles({ hello: 1 })).toBeNull();
    const r = importProfiles({ format: 'ludax-proxy-switcher', version: 1, profiles: [server, { id: 'bad', kind: 'server' }] })!;
    expect(r.profiles).toHaveLength(1);
    expect(r.skipped).toBe(1);
  });
  it('list to profiles keeps logins only for HTTP(S)', () => {
    const r = profilesFromList(
      [
        { scheme: 'http', host: 'h', port: 1, username: 'u', password: 'p' },
        { scheme: 'socks5', host: 's', port: 2, username: 'u', password: 'p' },
      ],
      0,
    );
    expect(r.profiles).toHaveLength(2);
    expect(Object.keys(r.secrets)).toEqual([r.profiles[0]!.id]);
  });
});

describe('SwitchyOmega import', () => {
  it('maps fixed, pac and switch profiles and reports what it skipped', () => {
    const r = importOmega(omega);
    const names = r.profiles.map((p) => `${p.kind}:${p.name}`).sort();
    expect(names).toEqual(['pac:Company PAC', 'server:Home SOCKS', 'server:Work HTTP', 'switch:auto switch']);
    const work = r.profiles.find((p) => p.name === 'Work HTTP')!;
    expect(work.kind === 'server' && [work.scheme, work.host, work.port]).toEqual(['http', 'proxy.work.test', 3128]);
    expect(r.secrets[work.id]).toEqual({ username: 'alice', password: 'wonder' });
    const auto = r.profiles.find((p) => p.kind === 'switch')!;
    if (auto.kind !== 'switch') throw new Error();
    expect(auto.rules.map((x) => [x.type, x.pattern])).toEqual([
      ['wildcard', '*.work.test'],
      ['regex', '^intranet\\d+$'],
      ['wildcard', '*.media.test'],
    ]);
    expect(auto.rules[2]!.target).toBe(MISSING);
    expect(auto.fallback).toBe('direct');
    expect(r.skipped.join('\n')).toMatch(/UrlWildcardCondition/);
    expect(r.skipped.join('\n')).toMatch(/inline PAC/);
  });
  it('rejects garbage', () => {
    expect(importOmega(null).profiles).toEqual([]);
    expect(importOmega({ a: 1 }).skipped).toEqual(['no profiles found']);
  });
});

describe('site rules', () => {
  it('host from url', () => {
    expect(siteHost('https://www.Example.com/path')).toBe('example.com');
    expect(siteHost('chrome://extensions')).toBeNull();
  });
  it('creates an auto switch that keeps the current proxy as fallback', () => {
    const r = addSiteRule([server], 'a', null, 'example.com', 'bypass');
    expect(r.ok && r.created).toBe(true);
    if (!r.ok) return;
    const created = r.profiles.find((p) => p.kind === 'switch')!;
    expect(created.kind === 'switch' && created.fallback).toBe('a');
    expect(created.kind === 'switch' && created.rules[0]).toMatchObject({ pattern: 'example.com', target: 'direct' });
  });
  it('adds to the active switch, replacing the same pattern', () => {
    const r = addSiteRule([server, sw], 's', null, 'x.test', 'proxy');
    if (!r.ok) throw new Error();
    const s = r.profiles.find((p) => p.id === 's')!;
    expect(s.kind === 'switch' && s.rules.map((x) => x.pattern)).toEqual(['x.test']);
  });
  it('proxy needs a server profile', () => {
    expect(addSiteRule([], 'direct', null, 'x.test', 'proxy')).toEqual({ ok: false, reason: 'no_server' });
  });
});
