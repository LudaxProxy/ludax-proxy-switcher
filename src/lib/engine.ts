/**
 * The service worker's proxy engine: applies the intended mode, runs tester overlays with a
 * guaranteed restore, answers proxy logins, tracks proxy health, and keeps the badge current.
 *
 * Safety rules:
 *  - The intended state lives in storage before anything is applied; `reconcile()` (run on
 *    install, startup, every worker wake and every storage change) makes Chrome match it.
 *  - A test writes a restore record + an alarm before applying its overlay. If the worker dies
 *    mid-test, the next wake or the alarm restores the user's mode.
 *  - Nothing ever falls back to a direct connection on its own.
 */
import { AttemptTracker, decideAuth } from './auth';
import { buildConfig, serversInUse, type ChromeProxyConfig } from './pac';
import { newId, serverKey, type Credential, type Profile, type ServerProfile } from './model';
import { checkIdentity, isError, WHOAMI_HOST, type CheckError, type Identity } from './whoami';
import {
  pullSync,
  pushSync,
  readLocal,
  readSession,
  updateCounters,
  writeLocal,
  writeSession,
  type Health,
  type LocalState,
  type TestRecord,
} from './store';
import { t } from '../i18n/t';

export const RESTORE_ALARM = 'restore-after-test';
const TEST_TTL_MS = 30_000;
const NOTIFY_EVERY_MS = 10 * 60_000;
const PROXY_ERROR = /ERR_(PROXY|TUNNEL|SOCKS|MANDATORY_PROXY|HTTPS_PROXY)/;

/* ---------------------------------------------------------------- caching */

/** In-memory copy of what onAuthRequired needs, refreshed from storage on every change. */
let cache: { local: LocalState; testSecrets: Record<string, Credential> } | null = null;

export async function loadCache() {
  const [local, session] = await Promise.all([readLocal(), readSession()]);
  cache = { local, testSecrets: session.testSecrets };
  return cache;
}

async function state() {
  return cache ?? loadCache();
}

/* ---------------------------------------------------------------- apply */

function sameConfig(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function desiredConfig(local: LocalState, now = Date.now()): ChromeProxyConfig {
  const test = local.test && local.test.expiresAt > now ? local.test : null;
  return buildConfig({
    mode: local.mode,
    profiles: local.profiles,
    overlay: test ? { host: WHOAMI_HOST, via: test.server } : null,
  });
}

let applying: Promise<void> = Promise.resolve();

/** Makes Chrome's proxy setting match storage. Serialized; safe to call any time. */
export function reconcile(): Promise<void> {
  applying = applying.then(doReconcile, doReconcile);
  return applying;
}

async function doReconcile(): Promise<void> {
  const { local } = await loadCache();
  // A record with no test running in this worker is left over from a crash or a stopped
  // worker: restore at once instead of waiting for it to expire.
  if (local.test && (!testing || local.test.expiresAt <= Date.now())) {
    await writeLocal({ test: null });
    local.test = null;
  }
  const value = desiredConfig(local);
  const current = await chrome.proxy.settings.get({ incognito: false });
  if (current.levelOfControl === 'controlled_by_other_extensions' || current.levelOfControl === 'not_controllable') {
    await setHealth({ status: 'conflict', at: Date.now() });
    return;
  }
  if (!(current.levelOfControl === 'controlled_by_this_extension' && sameConfig(current.value, value)))
    await chrome.proxy.settings.set({ value, scope: 'regular' });
  await applyIncognito(local, value);
  const session = await readSession();
  if (session.health.status === 'conflict') await setHealth({ status: 'ok' });
  await updateBadge();
}

async function applyIncognito(local: LocalState, value: ChromeProxyConfig) {
  try {
    if (!(await chrome.extension.isAllowedIncognitoAccess())) return;
    if (local.settings.incognito === 'same') await chrome.proxy.settings.set({ value, scope: 'incognito_persistent' });
    else await chrome.proxy.settings.clear({ scope: 'incognito_persistent' });
  } catch {
    /* incognito not available */
  }
}

/* ---------------------------------------------------------------- modes */

export async function setMode(mode: string): Promise<void> {
  const { local } = await state();
  const valid = mode === 'direct' || mode === 'system' || local.profiles.some((p) => p.id === mode);
  if (!valid || mode === local.mode) return;
  await writeLocal({ mode });
  await updateCounters((c) => ({
    ...c,
    switches: c.switches + 1,
    lastProxyMode: mode !== 'direct' && mode !== 'system' ? mode : c.lastProxyMode,
  }));
  await writeSession({ identity: null, health: { status: 'ok' } });
  await reconcile();
  void refreshIdentity();
}

export async function toggle(): Promise<void> {
  const { local } = await state();
  if (local.mode !== 'direct') return setMode('direct');
  const { counters } = local;
  const back = counters?.lastProxyMode && local.profiles.some((p) => p.id === counters.lastProxyMode)
    ? counters.lastProxyMode
    : local.profiles[0]?.id;
  if (back) await setMode(back);
}

export async function nextProfile(): Promise<void> {
  const { local } = await state();
  const order = ['direct', ...local.profiles.map((p) => p.id)];
  const i = order.indexOf(local.mode);
  await setMode(order[(i + 1) % order.length]!);
}

/* ---------------------------------------------------------------- identity */

let checking: Promise<Identity | CheckError> | null = null;

/** Checks the current connection (one at a time) and stores the result for the popup. */
export function refreshIdentity(): Promise<Identity | CheckError> {
  checking ??= (async () => {
    const { local } = await state();
    if (local.test) return { error: 'rate_limited' } as CheckError;
    const mode = local.mode;
    const result = await checkIdentity();
    const profile = local.profiles.find((p) => p.id === mode);
    const expected = profile?.kind === 'server' && profile.ludax?.country ? profile.ludax.country.toUpperCase() : null;
    await writeSession({ identity: { mode, result, expectedCountry: expected } });
    if (!isError(result)) {
      const session = await readSession();
      if (session.health.status === 'down' || session.health.status === 'auth') await setHealth({ status: 'ok' });
    }
    await updateBadge();
    return result;
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/* ---------------------------------------------------------------- tester */

let testing = false;

export type TestInput = { profileId: string } | { server: ServerProfile; credential?: Credential };

export async function runTest(input: TestInput): Promise<Identity | CheckError> {
  if (testing) return { error: 'busy' };
  const { local } = await state();
  let server: ServerProfile | undefined;
  if ('profileId' in input) {
    const p = local.profiles.find((x) => x.id === input.profileId);
    if (p?.kind === 'server') server = p;
  } else {
    server = { ...input.server, id: newId('t') };
    if (input.credential) await writeSession({ testSecrets: { [server.id]: input.credential } });
  }
  if (!server) return { error: 'not_found' };
  testing = true;
  const record: TestRecord = { id: newId('x'), server, expiresAt: Date.now() + TEST_TTL_MS };
  try {
    await writeLocal({ test: record });
    await chrome.alarms.create(RESTORE_ALARM, { when: record.expiresAt + 1000 });
    await reconcile();
    return await checkIdentity({ timeoutMs: 12_000, fallback: false });
  } finally {
    await writeLocal({ test: null });
    await writeSession({ testSecrets: {} });
    await chrome.alarms.clear(RESTORE_ALARM);
    await reconcile();
    testing = false;
  }
}

export function isTesting() {
  return testing;
}

/* ---------------------------------------------------------------- auth */

const attempts = new AttemptTracker();

/** onAuthRequired (asyncBlocking). Never answers non-proxy challenges. */
export async function onAuth(details: chrome.webRequest.OnAuthRequiredDetails): Promise<chrome.webRequest.BlockingResponse> {
  const { local, testSecrets } = await state();
  const candidates: ServerProfile[] = [];
  if (local.test && local.test.expiresAt > Date.now()) candidates.push(local.test.server);
  candidates.push(...serversInUse(local.mode, local.profiles));
  const decision = decideAuth(
    { isProxy: details.isProxy, challenger: details.challenger, requestId: details.requestId },
    candidates,
    { ...local.secrets, ...testSecrets },
    attempts.get(details.requestId),
  );
  if (decision.action === 'ignore') return {};
  if (decision.action === 'cancel') {
    if (!local.test) await setHealth({ status: 'auth', server: decision.server, at: Date.now() });
    return { cancel: true };
  }
  attempts.bump(details.requestId, serverKey(details.challenger));
  return { authCredentials: decision.credential };
}

export function forgetRequest(requestId: string) {
  attempts.clear(requestId);
}

/* ---------------------------------------------------------------- health */

let lastNotified = 0;

export async function setHealth(health: Health) {
  await writeSession({ health });
  await updateBadge();
  if (health.status === 'ok' || health.status === 'conflict') return;
  const { local } = await state();
  if (!local.settings.notifications || Date.now() - lastNotified < NOTIFY_EVERY_MS) return;
  lastNotified = Date.now();
  const message = health.status === 'auth' ? t('healthAuth', health.server) : t('healthDown', health.error);
  try {
    await chrome.notifications.create('health', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('/icon/128.png'),
      title: t('healthNotified'),
      message: `${message} ${t('healthNeverDirect')}`,
      buttons: [{ title: t('healthSwitchDirect') }, { title: t('healthRetry') }],
      priority: 1,
    });
  } catch {
    /* notifications unavailable */
  }
}

export async function onRequestError(details: chrome.webRequest.OnErrorOccurredDetails) {
  // Read (then forget) whether we answered a login for this request: if we did and it still
  // failed at the proxy, the login was refused.
  const answeredFor = attempts.server(details.requestId);
  attempts.clear(details.requestId);
  if (testing || !PROXY_ERROR.test(details.error)) return;
  const { local } = await state();
  if (local.mode === 'direct') return;
  const session = await readSession();
  if (session.health.status === 'auth') return;
  if (answeredFor) {
    await setHealth({ status: 'auth', server: answeredFor, at: Date.now() });
    return;
  }
  if (session.health.status === 'down') return;
  await setHealth({ status: 'down', error: details.error.replace(/^net::/, ''), at: Date.now() });
}

export async function onMainFrameOk() {
  if (testing) return;
  const session = await readSession();
  if (session.health.status === 'down') await setHealth({ status: 'ok' });
}

/* ---------------------------------------------------------------- badge */

export async function updateBadge() {
  const [{ local }, session] = await Promise.all([state(), readSession()]);
  const profile = local.profiles.find((p) => p.id === local.mode);
  let text = '';
  let color = '#6d28d9';
  if (session.health.status !== 'ok') {
    text = '!';
    color = '#dc2626';
  } else if (local.mode === 'direct') text = '';
  else if (local.mode === 'system') {
    text = 'SYS';
    color = '#475569';
  } else {
    const id = session.identity?.mode === local.mode ? session.identity.result : null;
    text = id && !isError(id) && id.countryCode ? id.countryCode : 'ON';
    color = profile?.color ?? color;
  }
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
  try {
    await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  } catch {
    /* older Chrome */
  }
  const name =
    local.mode === 'direct' ? t('modeDirect') : local.mode === 'system' ? t('modeSystem') : profile?.name ?? '';
  await chrome.action.setTitle({ title: `${t('extName')}: ${name}` });
}

/* ---------------------------------------------------------------- sync */

export async function syncProfiles(local: LocalState) {
  if (!local.settings.syncProfiles) return;
  try {
    await pushSync(local.profiles);
  } catch {
    /* quota or sync off */
  }
}

/** On a fresh install, bring back synced profiles (without passwords). */
export async function restoreFromSync(): Promise<number> {
  const { local } = await loadCache();
  if (local.profiles.length || !local.settings.syncProfiles) return 0;
  try {
    const profiles: Profile[] = await pullSync();
    if (profiles.length) await writeLocal({ profiles });
    return profiles.length;
  } catch {
    return 0;
  }
}

export { serverKey };
