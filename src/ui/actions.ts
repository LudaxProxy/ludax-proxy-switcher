import { ludaxLogin, newSession } from '../lib/ludax-format';
import type { ServerProfile } from '../lib/model';
import { readLocal, writeLocal } from '../lib/store';

/** Gives a sticky Ludax profile a new session token (= a new IP) and rebuilds its login. */
export async function ludaxNewIp(profileId: string): Promise<boolean> {
  const local = await readLocal();
  const p = local.profiles.find((x) => x.id === profileId) as ServerProfile | undefined;
  const secret = local.secrets[profileId];
  if (!p?.ludax || !secret?.baseUser || !secret.basePassword) return false;
  const ludax = { ...p.ludax, sticky: true, session: newSession() };
  const login = ludaxLogin({ ...ludax, baseUser: secret.baseUser, basePassword: secret.basePassword });
  await writeLocal({
    profiles: local.profiles.map((x) => (x.id === profileId ? { ...p, ludax } : x)),
    secrets: { ...local.secrets, [profileId]: { ...secret, ...login } },
  });
  return true;
}

export function openOptions(hash = '') {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`/options.html${hash ? '#' + hash : ''}`) });
}

/**
 * Moves a LudaxProxy profile to another country (state, city and network cleared) with a fresh
 * session, so the next connection gets an IP there. The worker then refreshes Chrome's
 * saved login for the gateway and re-checks.
 */
export async function ludaxSetCountry(profileId: string, country: string, rename?: (p: ServerProfile) => string): Promise<boolean> {
  const local = await readLocal();
  const p = local.profiles.find((x) => x.id === profileId) as ServerProfile | undefined;
  const secret = local.secrets[profileId];
  if (!p?.ludax || !secret?.baseUser || !secret.basePassword) return false;
  const ludax = { ...p.ludax, country, state: '', city: '', asn: undefined, session: newSession() };
  const login = ludaxLogin({ ...ludax, baseUser: secret.baseUser, basePassword: secret.basePassword });
  const next = { ...p, ludax };
  if (rename) next.name = rename(next);
  await writeLocal({
    profiles: local.profiles.map((x) => (x.id === profileId ? next : x)),
    secrets: { ...local.secrets, [profileId]: { ...secret, ...login } },
  });
  return true;
}
