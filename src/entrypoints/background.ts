import {
  forgetRequest,
  keepDirectChecked,
  loadCache,
  nextProfile,
  onAuth,
  onMainFrameOk,
  onRequestError,
  reconcile,
  refreshIdentity,
  restoreFromSync,
  RESTORE_ALARM,
  runTest,
  setHealth,
  setMode,
  syncProfiles,
  syncSpoof,
  syncWebrtc,
  forgetChangedLogins,
  toggle,
  verifyProxy,
  type TestInput,
} from '../lib/engine';
import { readCounters, readLocal, writeLocal } from '../lib/store';
import { fixLudaxPorts } from '../lib/ludax-format';
import { deliverCheckResult } from '../lib/fresh-check';
import { onFirefoxRequest, type RequestDetails } from '../lib/firefox-proxy';
import type { CheckError, Identity } from '../lib/whoami';
import type { Credential } from '../lib/model';
import { UNINSTALL_URL } from '../lib/links';

type FirefoxProxyApi = {
  proxy: {
    onRequest: { addListener(fn: (d: RequestDetails) => unknown, filter: { urls: string[] }): void };
    onError: { addListener(fn: (e: unknown) => void): void };
  };
};
type AuthEvent = {
  addListener(
    fn: (d: chrome.webRequest.OnAuthRequiredDetails) => Promise<chrome.webRequest.BlockingResponse>,
    filter: { urls: string[] },
    spec: string[],
  ): void;
};

export type Message =
  | { type: 'setMode'; mode: string }
  | { type: 'toggle' }
  | { type: 'check' }
  | { type: 'test'; input: TestInput }
  | { type: 'retry' }
  | { type: 'checkResult'; id: string; result: Identity | CheckError };

export default defineBackground(() => {
  // Every listener is registered synchronously at the top level so Chrome can wake the worker for it.

  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === 'install') {
      const restored = await restoreFromSync();
      await writeLocal({ counters: await readCounters() });
      chrome.runtime.setUninstallURL(UNINSTALL_URL).catch(() => undefined);
      await chrome.tabs.create({ url: chrome.runtime.getURL(`/welcome.html${restored ? '?restored=' + restored : ''}`) });
    }
    if (reason === 'update') {
      const fixed = fixLudaxPorts((await readLocal()).profiles);
      if (fixed) await writeLocal({ profiles: fixed });
    }
    await reconcile();
    await syncSpoof();
    await syncWebrtc();
    void keepDirectChecked(true);
  });

  chrome.runtime.onStartup.addListener(
    () => void syncWebrtc().catch(() => undefined).then(reconcile).then(syncSpoof).then(() => keepDirectChecked(true)),
  );

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local' && ('profiles' in changes || 'mode' in changes || 'settings' in changes || 'secrets' in changes)) {
      if ('secrets' in changes) await forgetChangedLogins(
          changes.secrets!.oldValue as Record<string, Credential> | undefined,
          changes.secrets!.newValue as Record<string, Credential> | undefined,
        );
      // WebRTC first, so pages that load right after the switch are already protected.
      if ('mode' in changes || 'settings' in changes) await syncWebrtc().catch(() => undefined);
      await reconcile();
      void syncSpoof();
      if ('profiles' in changes || 'settings' in changes) void loadCache().then((c) => syncProfiles(c.local));
      if ('profiles' in changes || 'secrets' in changes) void refreshIdentity();
    }
    if (area === 'session' && 'testSecrets' in changes) await loadCache();
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === RESTORE_ALARM) void writeLocal({ test: null }).then(reconcile);
  });

  if (import.meta.env.FIREFOX) {
    // Firefox routes each request here (it cannot take an inline PAC). Must be registered at the
    // top level so a request wakes the event page.
    const proxy = (globalThis as unknown as { browser: FirefoxProxyApi }).browser.proxy;
    proxy.onRequest.addListener((d) => onFirefoxRequest(d), { urls: ['<all_urls>'] });
    proxy.onError.addListener(() => verifyProxy());
    // Firefox answers logins from a promise with 'blocking' (it has no 'asyncBlocking').
    (chrome.webRequest.onAuthRequired as unknown as AuthEvent).addListener(
      (details) => onAuth(details).catch(() => ({})),
      { urls: ['<all_urls>'] },
      ['blocking'],
    );
  } else {
    chrome.webRequest.onAuthRequired.addListener(
      (details, callback) => {
        onAuth(details).then(callback!, () => callback!({}));
        return undefined;
      },
      { urls: ['<all_urls>'] },
      ['asyncBlocking'],
    );
    // Confirm with a real check before reporting anything (a single failure is often site-specific).
    chrome.proxy.onProxyError.addListener(() => verifyProxy());
  }

  chrome.webRequest.onErrorOccurred.addListener((d) => void onRequestError(d), { urls: ['<all_urls>'] });

  chrome.webRequest.onCompleted.addListener((d) => {
    forgetRequest(d.requestId);
    if (d.type === 'main_frame' && d.statusCode < 500) void onMainFrameOk();
  }, { urls: ['<all_urls>'] });

  chrome.commands.onCommand.addListener((command) => {
    if (command === 'toggle-proxy') void toggle();
    if (command === 'next-profile') void nextProfile();
  });

  chrome.notifications.onButtonClicked.addListener((id, button) => {
    if (id !== 'health') return;
    chrome.notifications.clear(id);
    if (button === 0) void setMode('direct');
    else void setHealth({ status: 'ok' }).then(refreshIdentity);
  });

  chrome.runtime.onMessage.addListener((message: Message, sender, reply) => {
    // Extension pages only (popup, options, welcome). There are no content scripts and no
    // externally_connectable, so web pages cannot reach this listener anyway.
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('/'))) return false;
    const run = async () => {
      switch (message.type) {
        case 'setMode':
          return setMode(message.mode);
        case 'toggle':
          return toggle();
        case 'check':
          return refreshIdentity();
        case 'test':
          return runTest(message.input);
        case 'checkResult':
          return deliverCheckResult(message.id, message.result);
        case 'retry':
          await setHealth({ status: 'ok' });
          return refreshIdentity();
      }
    };
    run().then(reply, (e) => reply({ error: String(e?.message ?? e) }));
    return true;
  });

  // Every wake: make sure Chrome matches the intended state (also restores after a crash mid-test).
  void reconcile();
});
