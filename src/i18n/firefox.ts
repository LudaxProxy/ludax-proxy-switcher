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
  healthStaleLogin: 'Firefox may still be using the previous login for this proxy server. Restart Firefox to apply the new one.',
  profSocksAuth: 'Firefox cannot log in to SOCKS4 proxies. Use SOCKS5 for a username and password.',
  ludaxProtoHttpSub: 'Apps (Firefox itself uses SOCKS5)',
  ludaxBrowserPort: 'HTTP port (for apps; Firefox uses SOCKS5)',
  ludaxSocksNote: 'SOCKS5 (port $1) works in apps and scripts too: see “Use in code” below. Firefox connects to it over SOCKS5, so a new country or session applies at once. Same IPs and same targeting.',
  ludaxInstantHint: 'Changes apply right away: in Firefox, LudaxProxy profiles connect over SOCKS5, which sends the login with every connection.',
  ludaxRestartHint: 'Firefox still used the previous login. Restart Firefox to apply the new one.',
  fmtNote: 'Lines starting with # and CSV header rows are skipped. Logins work for HTTP, HTTPS and SOCKS5 proxies.',
  setIncognito: 'Private windows',
  setIncognitoDirect: 'Firefox default (allow the extension in private windows in about:addons)',
  setWebrtcAutoHint: 'Firefox then sends WebRTC (video calls, some games) only through the proxy, and goes back to normal on Direct. Calls can be slower through a proxy: turn this off if one has trouble.',
  setSync: 'Sync profiles between my Firefox browsers (never passwords)',
  setShortcutsHint: 'Change them in about:addons → gear menu → Manage Extension Shortcuts',
  setLanguageHint: 'Follows Firefox’s language.',
  welStep3Text: 'Click the puzzle icon in Firefox’s toolbar, then the gear next to LudaxProxy Switcher → Pin to Toolbar.',
  helpLimitSocks: 'SOCKS4 proxies cannot take a login. SOCKS5, HTTP and HTTPS can.',
  helpLimitCache: 'Firefox remembers an HTTP proxy’s login until it restarts. LudaxProxy profiles connect over SOCKS5 in Firefox, so changes apply at once. For other HTTP proxies, restart Firefox after changing the login of a server you already used.',
};
