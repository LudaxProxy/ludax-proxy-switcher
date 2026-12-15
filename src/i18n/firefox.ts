/**
 * Firefox wording for the English messages that name Chrome or say something only true of
 * Chrome. Used by t() in the Firefox build only (import.meta.env.FIREFOX); keys and $1..$9
 * placeholders match en.ts.
 */
import type { MessageKey } from './en';

export const firefox: Partial<Record<MessageKey, string>> = {
  webrtcProtectHint: 'Tells Firefox to send WebRTC only through the proxy (the “disable non-proxied UDP” WebRTC setting).',
  dnsProxied: 'With $1 proxies Firefox sends page hostnames to the proxy, which looks them up. Your own DNS server does not see them.',
  netAuth: 'The proxy asked for a login Firefox could not give ($1). Check the username and password.',
  healthConflict: 'Another extension controls Firefox’s proxy. Turn it off in Add-ons and themes (about:addons) to use this one.',
  healthStaleLogin: 'The proxy did not use the country of this login. Check the login, then press Check again.',
  profSocksAuth: 'Firefox cannot log in to SOCKS4 proxies. Use SOCKS5 for a username and password.',
  ludaxProtoHttpSub: 'Browser + apps',
  ludaxBrowserPort: 'HTTP port (used by the browser)',
  ludaxSocksNote: 'SOCKS5 (port $1) works in apps and scripts: see “Use in code” below. In the browser this profile connects over HTTP (port $2). Same IPs and same targeting.',
  ludaxInstantHint: 'Changes apply right away: the extension sends the new login with every request.',
  ludaxRestartHint: 'The proxy still used the previous login. Press Check again in a moment.',
  fmtNote: 'Lines starting with # and CSV header rows are skipped. Logins work for HTTP, HTTPS and SOCKS5 proxies.',
  setIncognito: 'Private windows',
  setIncognitoDirect: 'Firefox default (allow the extension in private windows in about:addons)',
  setWebrtcAutoHint: 'Firefox then sends WebRTC (video calls, some games) only through the proxy, and goes back to normal on Direct. Calls can be slower through a proxy: turn this off if one has trouble.',
  setSync: 'Sync profiles between my Firefox browsers (never passwords)',
  setShortcutsHint: 'Change them in about:addons → gear menu → Manage Extension Shortcuts',
  setLanguageHint: 'Follows Firefox’s language.',
  welStep3Text: 'Click the puzzle icon in Firefox’s toolbar, then the gear next to LudaxProxy Switcher → Pin to Toolbar.',
  helpLimitSocks: 'SOCKS4 proxies cannot take a login. SOCKS5, HTTP and HTTPS can.',
  helpLimitCache: 'The extension sends the saved login with every request, so a changed login applies at once.',
};
