import { describe, expect, it } from 'vitest';
import { AttemptTracker, decideAuth, MAX_ATTEMPTS } from '../../src/lib/auth';
import type { ServerProfile } from '../../src/lib/model';

const p = (id: string, host: string, port: number, scheme: ServerProfile['scheme'] = 'http'): ServerProfile => ({
  id, kind: 'server', name: id, color: '#8b5cf6', scheme, host, port, bypass: [],
});
const secrets = { a: { username: 'ua', password: 'pa' }, b: { username: 'ub', password: 'pb' }, s: { username: 'us', password: 'ps' } };

describe('decideAuth', () => {
  const candidates = [p('a', 'proxy.a', 1), p('b', 'Proxy.B', 2, 'https'), p('s', 'socks.c', 3, 'socks5')];
  it('never answers a website login prompt', () => {
    expect(decideAuth({ isProxy: false, challenger: { host: 'proxy.a', port: 1 }, requestId: '1' }, candidates, secrets, 0)).toEqual({ action: 'ignore' });
  });
  it('answers only the matching server', () => {
    expect(decideAuth({ isProxy: true, challenger: { host: 'proxy.b', port: 2 }, requestId: '1' }, candidates, secrets, 0)).toEqual({
      action: 'answer', credential: { username: 'ub', password: 'pb' }, profileId: 'b',
    });
    expect(decideAuth({ isProxy: true, challenger: { host: 'proxy.a', port: 2 }, requestId: '1' }, candidates, secrets, 0)).toEqual({ action: 'ignore' });
    expect(decideAuth({ isProxy: true, challenger: { host: 'evil.test', port: 1 }, requestId: '1' }, candidates, secrets, 0)).toEqual({ action: 'ignore' });
  });
  it('never answers for SOCKS profiles', () => {
    expect(decideAuth({ isProxy: true, challenger: { host: 'socks.c', port: 3 }, requestId: '1' }, candidates, secrets, 0).action).toBe('ignore');
  });
  it('profiles without a username are not answered', () => {
    expect(decideAuth({ isProxy: true, challenger: { host: 'proxy.a', port: 1 }, requestId: '1' }, candidates, {}, 0).action).toBe('ignore');
  });
  it('cancels after the attempt limit', () => {
    expect(decideAuth({ isProxy: true, challenger: { host: 'proxy.a', port: 1 }, requestId: '1' }, candidates, secrets, MAX_ATTEMPTS)).toEqual({
      action: 'cancel', server: 'proxy.a:1',
    });
  });
  it('the first candidate wins when two share a server (test profile goes first)', () => {
    const r = decideAuth({ isProxy: true, challenger: { host: 'proxy.a', port: 1 }, requestId: '1' }, [p('b', 'proxy.a', 1), p('a', 'proxy.a', 1)], secrets, 0);
    expect(r.action === 'answer' && r.profileId).toBe('b');
  });
});

describe('AttemptTracker', () => {
  it('counts and evicts', () => {
    const t = new AttemptTracker(2);
    t.bump('x');
    t.bump('x');
    t.bump('y');
    t.bump('z');
    expect(t.get('x')).toBe(0);
    expect(t.get('z')).toBe(1);
  });
});
