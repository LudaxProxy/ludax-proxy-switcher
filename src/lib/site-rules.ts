/**
 * "Always proxy this site" / "Never proxy this site" from the popup. Pure: returns the new
 * profile list (or a reason it cannot), the caller saves it.
 */
import { newId, PALETTE, type ActiveMode, type Profile, type Rule, type SwitchProfile } from './model';

export type SiteRuleResult =
  | { ok: true; profiles: Profile[]; switchId: string; switchName: string; created: boolean }
  | { ok: false; reason: 'no_host' | 'no_server' };

/** The host a rule should use: no scheme, no port, no leading "www.". */
export function siteHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export function addSiteRule(
  profiles: Profile[],
  mode: ActiveMode,
  lastProxyMode: string | null,
  host: string,
  action: 'proxy' | 'bypass',
  switchName = 'Auto switch',
): SiteRuleResult {
  if (!host) return { ok: false, reason: 'no_host' };
  const active = profiles.find((p) => p.id === mode);
  let target = 'direct';
  if (action === 'proxy') {
    const candidates = [active, profiles.find((p) => p.id === lastProxyMode)];
    if (active?.kind === 'switch') {
      const fb = profiles.find((p) => p.id === active.fallback);
      candidates.unshift(fb);
    }
    const server = candidates.find((p) => p?.kind === 'server') ?? profiles.find((p) => p.kind === 'server');
    if (!server) return { ok: false, reason: 'no_server' };
    target = server.id;
  }
  let sw = (active?.kind === 'switch' ? active : profiles.find((p) => p.kind === 'switch')) as SwitchProfile | undefined;
  let created = false;
  if (!sw) {
    created = true;
    sw = {
      id: newId(),
      kind: 'switch',
      name: switchName,
      color: PALETTE[2]!,
      rules: [],
      fallback: active?.kind === 'server' ? active.id : 'direct',
    };
  }
  const rule: Rule = { id: newId('r'), type: 'wildcard', pattern: host, target, enabled: true };
  const rules = [rule, ...sw.rules.filter((r) => !(r.type === 'wildcard' && r.pattern.toLowerCase() === host))];
  const updated: SwitchProfile = { ...sw, rules };
  const next = created ? [...profiles, updated] : profiles.map((p) => (p.id === updated.id ? updated : p));
  return { ok: true, profiles: next, switchId: updated.id, switchName: updated.name, created };
}
