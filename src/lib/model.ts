/**
 * The extension's data model. Profiles never hold passwords: those live in a separate
 * `secrets` record in chrome.storage.local and are never synced, exported by default,
 * or sent anywhere but the matching proxy server.
 */
import { z } from 'zod';

export const SCHEMES = ['http', 'https', 'socks4', 'socks5'] as const;
export type Scheme = (typeof SCHEMES)[number];

export const HOST_RE = /^(?:\[[0-9a-fA-F:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)$/;

const id = z.string().regex(/^[a-z0-9_-]{1,40}$/i);
const name = z.string().trim().min(1).max(60);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);

/**
 * Ludax targeting the helper turned into a login (kept so the editor can show it again).
 * The base username and password the user pasted live in the secret, never here.
 */
export const LudaxMeta = z.object({
  product: z.enum(['residential', 'premium']),
  country: z.string().regex(/^([a-z]{2})?$/),
  state: z.string().max(64),
  city: z.string().max(64),
  sticky: z.boolean(),
  minutes: z.number().int().min(1).max(1000),
  session: z.string().regex(/^([a-z0-9]{3,24})?$/i),
  /** HTTP for Chrome; SOCKS5 only for the "Use in code" snippets (Chrome cannot log in to SOCKS). */
  protocol: z.enum(['http', 'socks5']).optional(),
  /** Premium pool only: the device the IP comes from (windows, android, ios, macos). */
  device: z.string().max(16).optional(),
  /** Premium pool only: the network (ISP) by its AS number, within the country (`-asn-`). */
  asn: z.string().regex(/^([1-9][0-9]{0,9})?$/).optional(),
});
export type LudaxMeta = z.infer<typeof LudaxMeta>;

export const ServerProfile = z.object({
  id,
  kind: z.literal('server'),
  name,
  color,
  scheme: z.enum(SCHEMES),
  host: z.string().max(253).regex(HOST_RE),
  port: z.number().int().min(1).max(65535),
  /** Hosts that bypass this proxy (wildcards allowed: *.example.com, 10.*, <local>). */
  bypass: z.array(z.string().max(255)).max(500),
  ludax: LudaxMeta.optional(),
});
export type ServerProfile = z.infer<typeof ServerProfile>;

export const PacProfile = z.object({
  id,
  kind: z.literal('pac'),
  name,
  color,
  url: z.string().url().max(2048),
});
export type PacProfile = z.infer<typeof PacProfile>;

export const Rule = z.object({
  id,
  /** wildcard: *.example.com / example.com (also matches subdomains) ; regex: tested against the host. */
  type: z.enum(['wildcard', 'regex']),
  pattern: z.string().trim().min(1).max(500),
  /** A server profile id, or 'direct'. */
  target: z.string().min(1).max(40),
  enabled: z.boolean(),
});
export type Rule = z.infer<typeof Rule>;

export const SwitchProfile = z.object({
  id,
  kind: z.literal('switch'),
  name,
  color,
  rules: z.array(Rule).max(2000),
  /** Where everything that matches no rule goes: a server profile id or 'direct'. */
  fallback: z.string().min(1).max(40),
});
export type SwitchProfile = z.infer<typeof SwitchProfile>;

export const Profile = z.discriminatedUnion('kind', [ServerProfile, PacProfile, SwitchProfile]);
export type Profile = z.infer<typeof Profile>;

export const Credential = z.object({
  username: z.string().max(512),
  password: z.string().max(512),
  /** Ludax profiles: what the user pasted, so the login can be rebuilt with new targeting. */
  baseUser: z.string().max(64).optional(),
  basePassword: z.string().max(128).optional(),
});
export type Credential = z.infer<typeof Credential>;

/** 'direct' and 'system' are built in; anything else is a profile id. */
export type ActiveMode = 'direct' | 'system' | string;

export const Settings = z.object({
  theme: z.enum(['system', 'dark', 'light']),
  incognito: z.enum(['same', 'direct']),
  notifications: z.boolean(),
  hideOffers: z.boolean(),
  syncProfiles: z.boolean(),
  /** Time zone / language websites see: match the proxy's country, a fixed choice, or off. */
  tzMode: z.enum(['auto', 'manual', 'off']),
  tzManual: z.string().max(64),
  langMode: z.enum(['auto', 'manual', 'off']),
  langManual: z.string().max(20),
  /** Turn on Chrome's WebRTC protection while a proxy is on, and off again on Direct/System. */
  webrtcAuto: z.boolean(),
  /** Answer websites' location requests (navigator.geolocation) with "denied" while a proxy is on. */
  geoBlock: z.boolean(),
});
export type Settings = z.infer<typeof Settings>;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  incognito: 'same',
  notifications: true,
  hideOffers: false,
  syncProfiles: true,
  tzMode: 'auto',
  tzManual: '',
  langMode: 'auto',
  langManual: '',
  webrtcAuto: true,
  geoBlock: true,
};

export const PALETTE = ['#8b5cf6', '#60a5fa', '#22d3ee', '#7ee89a', '#eab308', '#f472b6', '#fb923c', '#a3a3a3'];

export function newId(prefix = 'p'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return prefix + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Chrome can only answer login prompts from HTTP and HTTPS proxies. Firefox also logs in to
 * SOCKS5 (the login goes in its proxy info, lib/firefox-proxy.ts).
 */
export function supportsAuth(scheme: Scheme): boolean {
  return scheme === 'http' || scheme === 'https' || (!!import.meta.env.FIREFOX && scheme === 'socks5');
}

export function serverKey(p: { host: string; port: number }): string {
  return `${p.host.toLowerCase().replace(/^\[|\]$/g, '')}:${p.port}`;
}
