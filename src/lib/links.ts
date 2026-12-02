/**
 * Every link to ludaxproxy.com goes through here. Only pages verified to exist (Phase 0,
 * 2026-12-02) are allowed, and every link carries UTM tags for Google Analytics
 * (utm_source=chrome_extension, utm_medium=extension, utm_campaign=<where in the extension>).
 * The owner's referral code EXTENSION10 (confirmed 2026-12-02) is added as `ref`: the site
 * stores it in a 30-day cookie and keeps our UTM tags (verified). VITE_LUDAX_REF overrides it.
 */
export const SITE = 'https://ludaxproxy.com';

export const PAGES = {
  home: '/',
  pricing: '/pricing',
  signup: '/signup',
  tools: '/tools',
  webrtcTest: '/tools/webrtc-leak-test',
  ipLookup: '/tools/ip-lookup',
  ipv6: '/tools/ipv6-checker',
  tlsProxy: '/tools/tls-proxy',
  products: '/products',
  residential: '/products/residential-proxies',
  residentialTls: '/products/residential-tls-proxies',
} as const;

export type Page = keyof typeof PAGES;

export const REPO = 'https://github.com/LudaxProxy/ludax-proxy-switcher';
export const DOCS = 'https://ludaxproxy.github.io/ludax-proxy-switcher';
export const PRIVACY_URL = `${DOCS}/privacy.html`;
export const UNINSTALL_URL = `${DOCS}/uninstall.html`;
export const ISSUES_URL = `${REPO}/issues/new/choose`;
/** Filled in once the store listing exists; until then the rating prompt stays hidden. */
export const STORE_REVIEWS_URL: string = '';

export const DEFAULT_REF = 'EXTENSION10';
const REF = (import.meta.env?.VITE_LUDAX_REF as string | undefined) ?? DEFAULT_REF;

export function siteUrl(page: Page, campaign: string, ref: string = REF): string {
  const url = new URL(PAGES[page], SITE);
  url.searchParams.set('utm_source', 'chrome_extension');
  url.searchParams.set('utm_medium', 'extension');
  url.searchParams.set('utm_campaign', campaign.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'general');
  if (/^[A-Z0-9]{3,20}$/.test(ref)) url.searchParams.set('ref', ref);
  return url.toString();
}
