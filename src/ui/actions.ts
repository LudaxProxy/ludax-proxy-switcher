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
