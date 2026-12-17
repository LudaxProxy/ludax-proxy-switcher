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
import { buildConfig, buildRouting, serversInUse, type ChromeProxyConfig } from './pac';
import { chromeCode, setFirefoxRouting } from './firefox-proxy';
import { newId, serverKey, supportsAuth, type Credential, type Profile, type ServerProfile } from './model';
import { applySpoof, desiredSpoof } from './spoof';
import { autoWebrtcAction, PROTECTED_POLICY, type WebrtcPolicy } from './webrtc';
import { isLudaxHost } from './ludax-format';
import { isError, WHOAMI_HOST, type CheckError, type Identity } from './whoami';
import { freshCheck } from './fresh-check';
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
import { explainNetError, netCause } from './net-errors';

export const RESTORE_ALARM = 'restore-after-test';
const TEST_TTL_MS = 30_000;
const NOTIFY_EVERY_MS = 10 * 60_000;
const PROXY_ERROR = /ERR_(PROXY|TUNNEL|SOCKS|MANDATORY_PROXY|HTTPS_PROXY)/;
/** Health error for a PAC-file profile that Firefox did not let the extension apply. */
export const FIREFOX_PAC_BLOCKED = 'FIREFOX_PAC_NEEDS_PRIVATE_WINDOWS';
const IS_FIREFOX = import.meta.env.FIREFOX;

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
  if (IS_FIREFOX) return reconcileFirefox(local);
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

/**
 * Firefox: requests are routed by the proxy.onRequest listener (firefox-proxy.ts). A PAC file at
 * a URL can only be applied through Firefox's own connection settings, which an extension may
 * change only when it is allowed in private windows.
 */
async function reconcileFirefox(local: LocalState): Promise<void> {
  const now = Date.now();
  const test = local.test && local.test.expiresAt > now ? local.test : null;
  const routing = buildRouting({
    mode: local.mode,
    profiles: local.profiles,
    overlay: test ? { host: WHOAMI_HOST, via: test.server } : null,
  });
  const { testSecrets } = await readSession();
  setFirefoxRouting({
    routing,
    incognitoDefault: local.settings.incognito !== 'same',
    secrets: { ...local.secrets, ...testSecrets },
  });
  const settings = chrome.proxy.settings as unknown as {
    set(d: { value: unknown }): Promise<void>;
    clear(d: object): Promise<void>;
  };
  let pacBlocked = false;
  if (routing.kind === 'pac_url') {
    try {
      await settings.set({ value: { proxyType: 'autoConfig', autoConfigUrl: routing.url } });
    } catch {
      pacBlocked = true;
    }
  } else {
    await settings.clear({}).catch(() => undefined);
  }
  const session = await readSession();
  if (pacBlocked) await setHealth({ status: 'down', error: FIREFOX_PAC_BLOCKED, at: Date.now() });
  else if (session.health.status === 'conflict' || (session.health.status === 'down' && session.health.error === FIREFOX_PAC_BLOCKED))
    await setHealth({ status: 'ok' });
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
  lastPageErrorAt = 0; // page errors of the previous proxy say nothing about this one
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

/** The check in flight, and the mode it was started for (a check for another mode is never reused). */
let checking: Promise<Identity | CheckError> | null = null;
let checkingMode: string | null = null;

/**
 * What happened to the extension's own check requests (whoami / trace) at the network level:
 * Chrome's error code, and whether a login we gave was refused. fetch() only says "failed",
 * so onErrorOccurred fills this in and the check result carries the real cause.
 */
let ownCheck: { error: string | null; authRefused: string | null } = { error: null, authRefused: null };

function isOwnRequest(d: { initiator?: string; originUrl?: string; tabId: number }): boolean {
  if (d.tabId !== -1) return false;
  if (IS_FIREFOX) return (d.originUrl ?? '').startsWith(chrome.runtime.getURL('/'));
  return d.initiator === `chrome-extension://${chrome.runtime.id}`;
}

async function withCause(result: Identity | CheckError): Promise<Identity | CheckError> {
  if (!isError(result) || result.error === 'rate_limited') return result;
  await new Promise((r) => setTimeout(r, 150)); // onErrorOccurred can arrive just after fetch rejects
  if (ownCheck.authRefused) return { error: 'auth', detail: ownCheck.authRefused };
  return ownCheck.error ? { ...result, detail: ownCheck.error } : result;
}

/** Checks the current connection (one at a time) and stores the result for the popup. */
export async function refreshIdentity(): Promise<Identity | CheckError> {
  const { local: now } = await state();
  if (checking && checkingMode === now.mode) return checking;
  // A check for the previous mode is still running: let it finish, then check the new mode.
  if (checking) await checking.catch(() => undefined);
  if (checking && checkingMode === now.mode) return checking;
  checkingMode = now.mode;
  checking = (async () => {
    const { local } = await state();
    if (local.test) return { error: 'rate_limited' } as CheckError;
    const mode = local.mode;
    ownCheck = { error: null, authRefused: null };
    let result = await withCause(await freshCheck());
    // A proxy that refuses the check services (ERR_TUNNEL_CONNECTION_FAILED: often its upstream
    // refusing these particular hosts) can still be working for websites. Unless pages are
    // failing through it too, say "the check could not run", never "the proxy is down".
    const refusedCheck =
      isError(result) && result.error !== 'auth' && !!result.detail && netCause(result.detail) === 'refused';
    const pagesFailing = Date.now() - lastPageErrorAt < 90_000;
    if (refusedCheck && !pagesFailing) result = { error: 'check_refused', detail: (result as CheckError).detail };
    const profile = local.profiles.find((p) => p.id === mode);
    const expected = profile?.kind === 'server' && profile.ludax?.country ? profile.ludax.country.toUpperCase() : null;
    await writeSession({ identity: { mode, result, expectedCountry: expected } });
    await syncSpoof();
    const session = await readSession();
    if (!isError(result)) {
      if (session.health.status === 'down' || session.health.status === 'auth') await setHealth({ status: 'ok' });
    } else if (mode !== 'direct' && session.health.status !== 'conflict') {
      // The check service and every fallback failed through this proxy for a proxy reason
      // (unreachable, refused while pages fail too, refused login): a real proxy problem.
      if (result.error === 'auth') await setHealth({ status: 'auth', server: result.detail ?? '', at: Date.now() });
      else if (result.error !== 'check_refused' && result.detail && PROXY_ERROR.test(result.detail))
        await setHealth({ status: 'down', error: result.detail, at: Date.now() });
      else if (result.error === 'check_refused' && session.health.status === 'down') await setHealth({ status: 'ok' });
    }
    await updateBadge();
    return result;
  })().finally(() => {
    checking = null;
    checkingMode = null;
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
    ownCheck = { error: null, authRefused: null };
    return await withCause(await freshCheck({ timeoutMs: 12_000, fallback: false }));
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
  const message = health.status === 'auth' ? t('healthAuth', health.server) : explainNetError(health.error);
  try {
    await chrome.notifications.create('health', {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('/icon/128.png'),
      title: t('healthNotified'),
      message: `${message} ${t('healthNeverDirect')}`,
      // Firefox notifications have no buttons (and refuse the option).
      ...(IS_FIREFOX ? {} : { buttons: [{ title: t('healthSwitchDirect') }, { title: t('healthRetry') }], priority: 1 }),
    } as chrome.notifications.NotificationCreateOptions);
  } catch {
    /* notifications unavailable */
  }
}

export async function onRequestError(details: chrome.webRequest.OnErrorOccurredDetails) {
  // Read (then forget) whether we answered a login for this request: if we did and it still
  // failed at the proxy, the login was refused.
  const answeredFor = attempts.server(details.requestId);
  attempts.clear(details.requestId);
  const error = chromeCode(details.error);
  // The extension's own checks: only record the cause; the check result decides about health.
  if (isOwnRequest(details)) {
    if (PROXY_ERROR.test(error)) ownCheck.error = error;
    if (answeredFor && PROXY_ERROR.test(error)) ownCheck.authRefused = answeredFor;
    return;
  }
  if (testing || !PROXY_ERROR.test(error)) return;
  const { local } = await state();
  if (local.mode === 'direct') return;
  lastPageErrorAt = Date.now();
  const session = await readSession();
  if (session.health.status === 'auth') return;
  if (answeredFor) {
    await setHealth({ status: 'auth', server: answeredFor, at: Date.now() });
    return;
  }
  // One site failing through the proxy (a blocked site, a port the proxy refuses) is not the
  // proxy being down: confirm with a check through the proxy before saying so.
  verifyProxy();
}

let lastVerify = 0;
/** When a page (not the extension's own check) last failed at the proxy. */
let lastPageErrorAt = 0;

/** Runs a connection check (at most every 20 s); its result sets or clears the health. */
export function verifyProxy() {
  if (testing || checking || Date.now() - lastVerify < 20_000) return;
  lastVerify = Date.now();
  void refreshIdentity();
}

export async function onMainFrameOk() {
  if (testing) return;
  const session = await readSession();
  if (session.health.status === 'down') await setHealth({ status: 'ok' });
  void keepDirectChecked();
}

const DIRECT_RECHECK_MS = 5 * 60_000;
let lastDirectCheck = 0;

/**
 * On Direct / System the exit IP changes without the extension knowing (an OS VPN turned on or
 * off). While the time zone or language follows it, check again now and then as pages load.
 */
export async function keepDirectChecked(force = false) {
  const { local } = await state();
  if (local.mode !== 'direct' && local.mode !== 'system') return;
  if (local.settings.tzMode !== 'auto' && local.settings.langMode !== 'auto') return;
  if (!force && Date.now() - lastDirectCheck < DIRECT_RECHECK_MS) return;
  lastDirectCheck = Date.now();
  void refreshIdentity();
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
  await chrome.action.setTitle({ title: `${t('appName')}: ${name}` });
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

/* ---------------------------------------------------------------- time zone / language */

let spoofing: Promise<void> = Promise.resolve();

/**
 * Brings the time zone / language websites see in line with the settings and the proxy in use.
 * One run at a time, each from fresh state: a run started earlier (say on the mode change,
 * before the new IP was checked) can no longer finish last and undo the newer result.
 */
export function syncSpoof(): Promise<void> {
  spoofing = spoofing.then(doSyncSpoof, doSyncSpoof);
  return spoofing;
}

async function doSyncSpoof(): Promise<void> {
  const { local } = await loadCache();
  const session = await readSession();
  const mode = local.mode;
  const proxyOn = mode !== 'direct' && mode !== 'system';
  const profile = local.profiles.find((p) => p.id === mode);
  const ludax = profile?.kind === 'server' ? profile.ludax : undefined;
  const id = session.identity;
  const checked = id && id.mode === mode && !isError(id.result) ? id.result.countryCode : null;
  const country = checked ?? (ludax?.country ? ludax.country.toUpperCase() : null);
  const state_ = ludax && country === ludax.country.toUpperCase() ? ludax.state : undefined;
  // The worker is not spoofed: these are the browser's real time zone and languages.
  const real = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, languages: navigator.languages ?? [] };
  const want = desiredSpoof(local.settings, proxyOn, country, state_, real);
  // Always applied: registered page scripts outlive the session record (Chrome restarts).
  const applied = await applySpoof(want);
  if (applied.tz === session.spoof.tz && applied.lang === session.spoof.lang && applied.geo === session.spoof.geo) return;
  await writeSession({ spoof: applied });
}

/** Applies the automatic WebRTC protection for the current mode (see autoWebrtcAction). */
export async function syncWebrtc(): Promise<void> {
  const local = await readLocal();
  const proxyOn = local.mode !== 'direct' && local.mode !== 'system';
  const setting = chrome.privacy.network.webRTCIPHandlingPolicy;
  let r: { value: unknown; levelOfControl: string };
  try {
    r = await setting.get({});
  } catch {
    return;
  }
  const policy = {
    value: r.value as WebrtcPolicy,
    controllable: r.levelOfControl === 'controllable_by_this_extension' || r.levelOfControl === 'controlled_by_this_extension',
    ours: r.levelOfControl === 'controlled_by_this_extension',
  };
  const action = autoWebrtcAction(local.settings.webrtcAuto && proxyOn, policy, local.webrtcAutoApplied);
  if (action === 'protect') {
    await setting.set({ value: PROTECTED_POLICY as chrome.privacy.IPHandlingPolicy });
    await writeLocal({ webrtcAutoApplied: true });
  } else if (action === 'release') {
    await setting.clear({});
    await writeLocal({ webrtcAutoApplied: false });
  } else if (local.webrtcAutoApplied && !policy.ours) {
    await writeLocal({ webrtcAutoApplied: false });
  }
}

/* ---------------------------------------------------------------- proxy logins */

const IP_HOST = /^(\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-f:]+\]?|localhost)$/i;

/**
 * Chrome keeps a proxy login until it restarts (Phase 0 finding), so a new Ludax country or
 * session would not apply. Clearing the browsing data of just the proxy's own address drops
 * that saved login (tests/e2e: the new login is used at once, other sites' cookies stay).
 * Only for the LudaxProxy gateway and IP-address proxies, which are not websites people use.
 */
export async function forgetChangedLogins(before: Record<string, Credential> | undefined, after: Record<string, Credential> | undefined) {
  const { local } = await state();
  const origins = new Set<string>();
  for (const p of local.profiles) {
    if (p.kind !== 'server' || !supportsAuth(p.scheme)) continue;
    const a = before?.[p.id];
    const b = after?.[p.id];
    if (!a || !b || (a.username === b.username && a.password === b.password)) continue;
    if (!isLudaxHost(p.host) && !IP_HOST.test(p.host)) continue;
    const host = p.host.includes(':') && !p.host.startsWith('[') ? `[${p.host}]` : p.host;
    origins.add(`${p.scheme}://${host}:${p.port}`);
  }
  // Firefox: the login is sent with every request (firefox-proxy.ts), so a saved one never applies.
  if (IS_FIREFOX || !origins.size || !chrome.browsingData) return;
  try {
    await chrome.browsingData.remove({ origins: [...origins] as [string, ...string[]] }, { cookies: true });
  } catch {
    /* the warning about Chrome's saved login still covers this */
  }
}
