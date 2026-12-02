/**
 * Imports a SwitchyOmega / ZeroOmega backup (.bak / .json: the "options" object with
 * "+Name" profile keys). Fixed-server profiles become server profiles (one per scheme
 * override, using the fallback proxy), PAC profiles with a URL become PAC profiles, and switch
 * profiles become auto-switch profiles with host wildcard / regex rules. Anything that cannot be
 * mapped faithfully (URL conditions, IP conditions, rule lists, inline PAC data) is skipped and
 * reported, never guessed.
 */
import { DEFAULT_BYPASS } from './pac';
import {
  HOST_RE,
  PALETTE,
  newId,
  type Credential,
  type Profile,
  type Rule,
  type Scheme,
  type ServerProfile,
} from './model';

export type ImportResult = {
  profiles: Profile[];
  secrets: Record<string, Credential>;
  skipped: string[];
};

type OmegaServer = { scheme?: string; host?: string; port?: number };
type OmegaProfile = {
  profileType?: string;
  name?: string;
  color?: string;
  fallbackProxy?: OmegaServer;
  proxyForHttp?: OmegaServer;
  proxyForHttps?: OmegaServer;
  bypassList?: { conditionType?: string; pattern?: string }[];
  auth?: { fallbackProxy?: { username?: string; password?: string } };
  pacUrl?: string;
  rules?: { condition?: { conditionType?: string; pattern?: string }; profileName?: string }[];
  defaultProfileName?: string;
};

export const MISSING = 'missing';

const SCHEME_MAP:Record<string, Scheme> = { http: 'http', https: 'https', socks4: 'socks4', socks5: 'socks5' };

function color(c: unknown, i: number): string {
  return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : PALETTE[i % PALETTE.length]!;
}

function name(s: unknown): string {
  return String(s ?? '').trim().slice(0, 60) || 'Imported';
}

export function importOmega(json: unknown): ImportResult {
  const result: ImportResult = { profiles: [], secrets: {}, skipped: [] };
  if (!json || typeof json !== 'object') {
    result.skipped.push('not a SwitchyOmega backup');
    return result;
  }
  const entries = Object.entries(json as Record<string, unknown>).filter(
    ([k, v]) => k.startsWith('+') && v && typeof v === 'object',
  ) as [string, OmegaProfile][];
  if (!entries.length) {
    result.skipped.push('no profiles found');
    return result;
  }
  const idByName = new Map<string, string>();
  entries.forEach(([key]) => idByName.set(key.slice(1), newId()));

  /** 'direct', a fixed profile's new id, or MISSING (blocked until the user picks one). */
  const resolveTarget = (profileName: string | undefined): string => {
    if (!profileName || profileName === 'direct') return 'direct';
    const id = idByName.get(profileName);
    const p = entries.find(([k]) => k.slice(1) === profileName)?.[1];
    return id && p?.profileType === 'FixedProfile' ? id : MISSING;
  };

  entries.forEach(([key, p], i) => {
    const title = name(p.name ?? key.slice(1));
    const id = idByName.get(key.slice(1))!;
    if (p.profileType === 'FixedProfile') {
      const server = p.fallbackProxy ?? p.proxyForHttps ?? p.proxyForHttp;
      const scheme = SCHEME_MAP[String(server?.scheme ?? '').toLowerCase()];
      if (!server || !scheme || !server.host || !HOST_RE.test(server.host) || !server.port) {
        result.skipped.push(`${title}: no usable proxy server`);
        return;
      }
      if (p.proxyForHttp || p.proxyForHttps) result.skipped.push(`${title}: per-scheme proxies merged into one`);
      const bypass = (p.bypassList ?? [])
        .filter((b) => (b.conditionType ?? 'BypassCondition') === 'BypassCondition' && b.pattern)
        .map((b) => b.pattern!.slice(0, 255));
      const profile: ServerProfile = {
        id,
        kind: 'server',
        name: title,
        color: color(p.color, i),
        scheme,
        host: server.host,
        port: Number(server.port),
        bypass: bypass.length ? bypass.slice(0, 500) : [...DEFAULT_BYPASS],
      };
      result.profiles.push(profile);
      const auth = p.auth?.fallbackProxy;
      if (auth?.username) result.secrets[id] = { username: String(auth.username), password: String(auth.password ?? '') };
    } else if (p.profileType === 'PacProfile') {
      if (p.pacUrl && /^https?:\/\//i.test(p.pacUrl)) {
        result.profiles.push({ id, kind: 'pac', name: title, color: color(p.color, i), url: p.pacUrl });
      } else result.skipped.push(`${title}: inline PAC scripts are not imported`);
    } else if (p.profileType === 'SwitchProfile') {
      const rules: Rule[] = [];
      for (const r of p.rules ?? []) {
        const type = r.condition?.conditionType;
        const pattern = r.condition?.pattern ?? '';
        const target = resolveTarget(r.profileName);
        if (type === 'HostWildcardCondition') rules.push({ id: newId('r'), type: 'wildcard', pattern, target, enabled: true });
        else if (type === 'HostRegexCondition') rules.push({ id: newId('r'), type: 'regex', pattern, target, enabled: true });
        else result.skipped.push(`${title}: ${type ?? 'unknown'} rule "${pattern}" skipped`);
      }
      result.profiles.push({
        id,
        kind: 'switch',
        name: title,
        color: color(p.color, i),
        rules,
        fallback: resolveTarget(p.defaultProfileName),
      });
    } else if (p.profileType && !['DirectProfile', 'SystemProfile'].includes(p.profileType)) {
      result.skipped.push(`${title}: ${p.profileType} is not supported`);
    }
  });
  // A rule or default that points at a profile that was not imported keeps pointing at a
  // missing profile: the switcher then blocks that traffic (never sends it direct) and the
  // editor asks the user to choose a profile.
  const ids = new Set(result.profiles.map((p) => p.id));
  for (const p of result.profiles) {
    if (p.kind !== 'switch') continue;
    for (const r of p.rules)
      if (r.target !== 'direct' && !ids.has(r.target))
        result.skipped.push(`${p.name}: rule "${r.pattern}" needs a profile (its target was not imported)`);
    if (p.fallback !== 'direct' && !ids.has(p.fallback))
      result.skipped.push(`${p.name}: default profile was not imported; choose one after import`);
  }
  return result;
}
