/**
 * Export / import of the extension's own profile files, plus turning pasted proxy lists into
 * profiles. Passwords are left out of exports unless the user asks; imported profiles get new
 * ids (switch rules are remapped) so they never overwrite what is already there.
 */
import { Credential, newId, PALETTE, Profile, type ServerProfile } from './model';
import { DEFAULT_BYPASS } from './pac';
import type { ParsedProxy } from './parse';

export const FORMAT = 'ludax-proxy-switcher';

export type ExportFile = {
  format: typeof FORMAT;
  version: 1;
  exportedAt: string;
  profiles: Profile[];
  secrets?: Record<string, Credential>;
};

export function exportProfiles(profiles: Profile[], secrets: Record<string, Credential>, withPasswords: boolean): ExportFile {
  const file: ExportFile = { format: FORMAT, version: 1, exportedAt: new Date().toISOString(), profiles };
  if (withPasswords) {
    const ids = new Set(profiles.map((p) => p.id));
    file.secrets = Object.fromEntries(Object.entries(secrets).filter(([id]) => ids.has(id)));
  }
  return file;
}

export type ImportedFile = { profiles: Profile[]; secrets: Record<string, Credential>; skipped: number };

export function importProfiles(json: unknown): ImportedFile | null {
  if (!json || typeof json !== 'object' || (json as ExportFile).format !== FORMAT) return null;
  const raw = (json as ExportFile).profiles;
  if (!Array.isArray(raw)) return null;
  const valid: Profile[] = [];
  let skipped = 0;
  for (const item of raw) {
    const p = Profile.safeParse(item);
    if (p.success) valid.push(p.data);
    else skipped++;
  }
  const remap = new Map(valid.map((p) => [p.id, newId()]));
  const target = (id: string) => (id === 'direct' ? id : remap.get(id) ?? 'missing');
  const profiles = valid.map((p): Profile => {
    const id = remap.get(p.id)!;
    if (p.kind !== 'switch') return { ...p, id };
    return { ...p, id, fallback: target(p.fallback), rules: p.rules.map((r) => ({ ...r, target: target(r.target) })) };
  });
  const secrets: Record<string, Credential> = {};
  const rawSecrets = (json as ExportFile).secrets;
  if (rawSecrets && typeof rawSecrets === 'object')
    for (const [oldId, value] of Object.entries(rawSecrets)) {
      const c = Credential.safeParse(value);
      const id = remap.get(oldId);
      if (c.success && id) secrets[id] = c.data;
    }
  return { profiles, secrets, skipped };
}

/** Pasted proxies as server profiles named after their server. */
export function profilesFromList(list: ParsedProxy[], startIndex: number): { profiles: ServerProfile[]; secrets: Record<string, Credential> } {
  const profiles: ServerProfile[] = [];
  const secrets: Record<string, Credential> = {};
  list.forEach((p, i) => {
    const id = newId();
    profiles.push({
      id,
      kind: 'server',
      name: `${p.host}:${p.port}`.slice(0, 60),
      color: PALETTE[(startIndex + i) % PALETTE.length]!,
      scheme: p.scheme,
      host: p.host,
      port: p.port,
      bypass: [...DEFAULT_BYPASS],
    });
    if (p.username && (p.scheme === 'http' || p.scheme === 'https')) secrets[id] = { username: p.username, password: p.password };
  });
  return { profiles, secrets };
}
