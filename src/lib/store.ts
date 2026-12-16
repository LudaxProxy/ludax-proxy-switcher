/**
 * Typed access to chrome.storage. Everything is validated on read, so a damaged or hand-edited
 * value can never reach the PAC builder.
 *
 * local   : profiles, secrets (passwords), mode, settings, test record, counters. Never synced.
 * session : identity results, health, temporary test logins (cleared when Chrome closes;
 *           trusted extension pages only).
 * sync    : (optional) profiles only, one item each. Profiles never contain passwords.
 */
import { z } from 'zod';
import { Credential, DEFAULT_SETTINGS, Profile, Settings, ServerProfile, type ActiveMode } from './model';
import type { CheckError, Identity } from './whoami';

export const TestRecord = z.object({
  id: z.string().max(40),
  server: ServerProfile,
  expiresAt: z.number(),
});
export type TestRecord = z.infer<typeof TestRecord>;

export const Counters = z.object({
  installedAt: z.number(),
  switches: z.number().int().nonnegative(),
  seen: z.record(z.string(), z.number()),
  ratedOrDeclined: z.boolean(),
  /** The last proxy mode, so "turn on" can go back to it. */
  lastProxyMode: z.string().max(40).nullable(),
});
export type Counters = z.infer<typeof Counters>;

export type Health =
  | { status: 'ok' }
  | { status: 'down'; error: string; at: number }
  | { status: 'auth'; server: string; at: number }
  | { status: 'conflict'; at: number };

export type IdentityState = {
  mode: ActiveMode;
  result: Identity | CheckError;
  /** For Ludax profiles: the country the login asks for, if any. */
  expectedCountry: string | null;
};

const LOCAL_DEFAULTS = {
  profiles: [] as Profile[],
  secrets: {} as Record<string, Credential>,
  mode: 'direct' as ActiveMode,
  settings: DEFAULT_SETTINGS,
  test: null as TestRecord | null,
  counters: null as Counters | null,
  /** True while the WebRTC protection in force is the one webrtcAuto turned on. */
  webrtcAutoApplied: false,
};

export type LocalState = typeof LOCAL_DEFAULTS;

function parseProfiles(raw: unknown): Profile[] {
  if (!Array.isArray(raw)) return [];
  const out: Profile[] = [];
  for (const item of raw) {
    const p = Profile.safeParse(item);
    if (p.success) out.push(p.data);
  }
  return out;
}

function parseSecrets(raw: unknown): Record<string, Credential> {
  const out: Record<string, Credential> = {};
  if (raw && typeof raw === 'object')
    for (const [id, value] of Object.entries(raw)) {
      const c = Credential.safeParse(value);
      if (c.success) out[id] = c.data;
    }
  return out;
}

export async function readLocal(): Promise<LocalState> {
  const raw = await chrome.storage.local.get(Object.keys(LOCAL_DEFAULTS));
  const settings = Settings.safeParse({ ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) });
  const test = TestRecord.safeParse(raw.test);
  const counters = Counters.safeParse(raw.counters);
  return {
    profiles: parseProfiles(raw.profiles),
    secrets: parseSecrets(raw.secrets),
    mode: typeof raw.mode === 'string' && raw.mode.length <= 40 ? raw.mode : 'direct',
    settings: settings.success ? settings.data : DEFAULT_SETTINGS,
    test: test.success ? test.data : null,
    counters: counters.success ? counters.data : null,
    webrtcAutoApplied: raw.webrtcAutoApplied === true,
  };
}

export async function writeLocal(patch: Partial<LocalState>): Promise<void> {
  await chrome.storage.local.set(patch);
}

export async function readCounters(): Promise<Counters> {
  const { counters } = await readLocal();
  return counters ?? { installedAt: Date.now(), switches: 0, seen: {}, ratedOrDeclined: false, lastProxyMode: null };
}

export async function updateCounters(fn: (c: Counters) => Counters): Promise<Counters> {
  const next = fn(await readCounters());
  await writeLocal({ counters: next });
  return next;
}

/* ------------------------------------------------------------------ session */

export type SessionState = {
  identity: IdentityState | null;
  health: Health;
  /** Logins for proxies tested without saving (pasted lists). */
  testSecrets: Record<string, Credential>;
  /** Time zone / language websites are shown now (null = their real ones). */
  spoof: { tz: string | null; lang: string | null; geo: boolean };
};

export async function readSession(): Promise<SessionState> {
  const raw = await chrome.storage.session.get(['identity', 'health', 'testSecrets', 'spoof']);
  return {
    identity: (raw.identity as IdentityState | undefined) ?? null,
    health: (raw.health as Health | undefined) ?? { status: 'ok' },
    testSecrets: parseSecrets(raw.testSecrets),
    spoof: { tz: null, lang: null, geo: false, ...(raw.spoof as Partial<SessionState['spoof']> | undefined) },
  };
}

export async function writeSession(patch: Partial<SessionState>): Promise<void> {
  await chrome.storage.session.set(patch);
}

/* --------------------------------------------------------------------- sync */

const SYNC_PREFIX = 'p:';
const SYNC_ORDER = 'order';
const SYNC_ITEM_MAX = 8000;

/** Mirrors profiles (never secrets) into chrome.storage.sync, one item per profile. */
export async function pushSync(profiles: Profile[]): Promise<void> {
  const items: Record<string, unknown> = {};
  const order: string[] = [];
  for (const p of profiles) {
    const json = JSON.stringify(p);
    if (json.length + SYNC_PREFIX.length + p.id.length > SYNC_ITEM_MAX) continue;
    items[SYNC_PREFIX + p.id] = p;
    order.push(p.id);
  }
  items[SYNC_ORDER] = order.slice(0, 400);
  const existing = await chrome.storage.sync.get(null);
  const stale = Object.keys(existing).filter((k) => k.startsWith(SYNC_PREFIX) && !(k in items));
  if (stale.length) await chrome.storage.sync.remove(stale);
  await chrome.storage.sync.set(items);
}

export async function pullSync(): Promise<Profile[]> {
  const all = await chrome.storage.sync.get(null);
  const order = Array.isArray(all[SYNC_ORDER]) ? (all[SYNC_ORDER] as string[]) : [];
  return parseProfiles(order.map((id) => all[SYNC_PREFIX + id]));
}

export async function clearSync(): Promise<void> {
  await chrome.storage.sync.clear();
}
