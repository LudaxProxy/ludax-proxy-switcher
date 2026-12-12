/**
 * WebRTC leak check, ported from the Ludax website's free WebRTC leak test. It opens a WebRTC
 * connection to nobody and reads the addresses the browser offers, which any website can
 * read the same way. One STUN request to Cloudflare's public STUN server shows the address the
 * browser reaches the internet from over UDP; when that differs from the address websites see
 * through the proxy, the real address leaks. Runs in an extension page (popup / options),
 * which has RTCPeerConnection; the service worker does not.
 */
import { parsePublicIp } from './ip';

export const STUN_SERVER = 'stun:stun.cloudflare.com:3478';
const GATHER_MS = 5000;

export type WebrtcAddress = { address: string; kind: 'public' | 'local' | 'hidden'; family: 4 | 6 | null };
export type WebrtcReport = { supported: boolean; addresses: WebrtcAddress[] };
export type Verdict = 'off' | 'safe' | 'leak' | 'notice' | 'unknown';
export type SiteIp = { ip: string; family: 4 | 6 } | null;

type PeerConnection = {
  onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null;
  onicegatheringstatechange: (() => void) | null;
  iceGatheringState: string;
  localDescription: { sdp: string } | null;
  createDataChannel(label: string): unknown;
  createOffer(): Promise<{ type: string; sdp?: string }>;
  setLocalDescription(description: { type: string; sdp?: string }): Promise<void>;
  close(): void;
};
type PeerConnectionClass = new (config: { iceServers: { urls: string }[] }) => PeerConnection;

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export function candidateAddress(line: string): string | null {
  const fields = line.replace(/^a=/, '').trim().split(/\s+/);
  if (!/^candidate:/i.test(fields[0] ?? '') || fields.length < 8) return null;
  const address = (fields[4] ?? '').replace(/^\[|\]$/g, '').toLowerCase();
  return address && address.length <= 253 ? address : null;
}

export function classify(address: string): WebrtcAddress | null {
  if (address.endsWith('.local')) return { address, kind: 'hidden', family: null };
  const parsed = parsePublicIp(address);
  if (parsed) return { address: parsed.text, kind: 'public', family: parsed.family };
  if (IPV4.test(address)) return address === '0.0.0.0' ? null : { address, kind: 'local', family: 4 };
  if (address.includes(':') && /^[0-9a-f:.]+$/.test(address)) return { address, kind: 'local', family: 6 };
  return null;
}

export async function gatherAddresses(
  Peer: PeerConnectionClass | undefined = (globalThis as unknown as { RTCPeerConnection?: PeerConnectionClass })
    .RTCPeerConnection,
  waitMs = GATHER_MS,
): Promise<WebrtcReport> {
  if (!Peer) return { supported: false, addresses: [] };
  let peer: PeerConnection;
  try {
    peer = new Peer({ iceServers: [{ urls: STUN_SERVER }] });
  } catch {
    return { supported: false, addresses: [] };
  }
  const lines: string[] = [];
  try {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, waitMs);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      peer.onicecandidate = (event) => {
        if (event.candidate) lines.push(event.candidate.candidate);
        else done();
      };
      peer.onicegatheringstatechange = () => {
        if (peer.iceGatheringState === 'complete') done();
      };
      peer.createDataChannel('ludax-leak-test');
      peer
        .createOffer()
        .then((offer) => peer.setLocalDescription(offer))
        .catch(done);
    });
    for (const line of (peer.localDescription?.sdp ?? '').split(/\r?\n/))
      if (line.startsWith('a=candidate:')) lines.push(line);
  } finally {
    peer.close();
  }
  const seen = new Map<string, WebrtcAddress>();
  for (const line of lines) {
    const address = candidateAddress(line);
    const item = address ? classify(address) : null;
    if (item && !seen.has(item.address)) seen.set(item.address, item);
  }
  const order = { public: 0, local: 1, hidden: 2 } as const;
  return { supported: true, addresses: [...seen.values()].sort((a, b) => order[a.kind] - order[b.kind]) };
}

/**
 * leak: a public address of the same family other than the one websites see.
 * notice: only an address of the other family differs. safe: none, or only the one sites see.
 */
export function verdict(report: WebrtcReport, site: SiteIp): Verdict {
  if (!report.supported) return 'off';
  const publics = report.addresses.filter((a) => a.kind === 'public');
  if (!publics.length) return 'safe';
  if (!site) return 'unknown';
  const other = publics.filter((a) => a.address !== site.ip);
  if (!other.length) return 'safe';
  return other.some((a) => a.family === site.family) ? 'leak' : 'notice';
}

/** Chrome's own WebRTC routing switch (chrome.privacy). 'disable_non_proxied_udp' = protected. */
export type WebrtcPolicy = 'default' | 'default_public_and_private_interfaces' | 'default_public_interface_only' | 'disable_non_proxied_udp';
export const PROTECTED_POLICY: WebrtcPolicy = 'disable_non_proxied_udp';

export type PolicyControl = { value: WebrtcPolicy | null; controllable: boolean; ours: boolean };

/**
 * Automatic protection: on while a proxy is on, off again afterwards, but only if it was the
 * automatic switch that turned it on. Protection the user turned on by hand is never undone,
 * and a setting another extension controls is never touched.
 */
export function autoWebrtcAction(want: boolean, policy: PolicyControl, appliedByAuto: boolean): 'protect' | 'release' | 'none' {
  if (want) return policy.controllable && policy.value !== PROTECTED_POLICY ? 'protect' : 'none';
  return appliedByAuto && policy.ours ? 'release' : 'none';
}

/**
 * What websites can read. Chrome applies its WebRTC setting to web pages but not to extension
 * pages, where this check runs (measured: with "disable non-proxied UDP" a website gets no
 * address at all, while an extension page still sees the network card's address). So the raw
 * result is filtered the way Chrome filters it for websites.
 */
export function siteView(report: WebrtcReport, policy: WebrtcPolicy | null): WebrtcReport {
  if (!report.supported) return report;
  if (policy === 'disable_non_proxied_udp') return { ...report, addresses: [] };
  if (policy === 'default_public_interface_only') return { ...report, addresses: report.addresses.filter((a) => a.kind === 'public') };
  return report;
}
