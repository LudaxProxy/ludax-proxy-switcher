import { useCallback, useEffect, useState } from 'react';
import { readLocal, readSession, writeLocal, type LocalState, type SessionState } from '../lib/store';
import type { Message } from '../entrypoints/background';
import type { Settings } from '../lib/model';
import { gatherAddresses, siteView, verdict, type Verdict, type WebrtcReport, PROTECTED_POLICY, type WebrtcPolicy } from '../lib/webrtc';
import type { Identity } from '../lib/whoami';

export function send<T = unknown>(message: Message): Promise<T> {
  return chrome.runtime.sendMessage(message) as Promise<T>;
}

/** Live view of extension storage (local + session). */
export function useExtState(): { local: LocalState; session: SessionState } | null {
  const [state, setState] = useState<{ local: LocalState; session: SessionState } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      Promise.all([readLocal(), readSession()]).then(([local, session]) => alive && setState({ local, session }));
    void load();
    const onChange = () => void load();
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return state;
}

export function useTheme(settings: Settings | undefined) {
  useEffect(() => {
    const apply = () => {
      const pref = settings?.theme ?? 'system';
      const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings?.theme]);
}

export async function saveSettings(patch: Partial<Settings>) {
  const { settings } = await readLocal();
  await writeLocal({ settings: { ...settings, ...patch } });
}

/* ------------------------------------------------------------------ WebRTC */

export type WebrtcState = { running: boolean; report: WebrtcReport | null; verdict: Verdict | null };

/**
 * Runs the WebRTC check in this page (the worker has no RTCPeerConnection) and reports what
 * websites see under Chrome's current WebRTC setting (`policy`).
 */
export function useWebrtc(identity: Identity | null, policy: WebrtcPolicy | null) {
  const [state, setState] = useState<WebrtcState>({ running: false, report: null, verdict: null });
  const run = useCallback(async () => {
    setState((s) => ({ ...s, running: true }));
    const report = await gatherAddresses();
    setState({ running: false, report, verdict: null });
  }, []);
  useEffect(() => {
    void run();
  }, [run]);
  const report = state.report ? siteView(state.report, policy) : null;
  const v = report ? verdict(report, identity ? { ip: identity.ip, family: identity.family } : null) : null;
  return { ...state, report, verdict: v, rerun: run };
}

export type PolicyState = { value: WebrtcPolicy | null; controllable: boolean; ours: boolean };

export function useWebrtcPolicy() {
  const [policy, setPolicy] = useState<PolicyState>({ value: null, controllable: true, ours: false });
  const load = useCallback(async () => {
    try {
      const r = await chrome.privacy.network.webRTCIPHandlingPolicy.get({});
      setPolicy({
        value: r.value as WebrtcPolicy,
        controllable: r.levelOfControl === 'controllable_by_this_extension' || r.levelOfControl === 'controlled_by_this_extension',
        ours: r.levelOfControl === 'controlled_by_this_extension',
      });
    } catch {
      setPolicy({ value: null, controllable: false, ours: false });
    }
  }, []);
  // The worker turns protection on and off as the proxy changes (webrtcAuto), so follow
  // Chrome's setting live: a value read once when the page opened goes stale on the next switch.
  useEffect(() => {
    void load();
    const event = chrome.privacy.network.webRTCIPHandlingPolicy.onChange;
    const onChange = () => void load();
    event.addListener(onChange);
    return () => event.removeListener(onChange);
  }, [load]);
  const protect = async () => {
    await chrome.privacy.network.webRTCIPHandlingPolicy.set({ value: PROTECTED_POLICY as chrome.privacy.IPHandlingPolicy });
    await chrome.storage.local.set({ webrtcAutoApplied: false });
    await load();
  };
  const undo = async () => {
    await chrome.privacy.network.webRTCIPHandlingPolicy.clear({});
    await chrome.storage.local.set({ webrtcAutoApplied: false });
    await load();
  };
  return { policy, protect, undo, protectedNow: policy.value === PROTECTED_POLICY };
}
