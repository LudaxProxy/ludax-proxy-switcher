# Changelog

## 0.1.2 (beta)

- A proxy that refuses the connection check but works for websites is no longer reported as down (“Your traffic is blocked”): the popup says the check could not run. The proxy is only reported as down when pages fail through it too.
- The check tries cloudflare.com, then api.ipify.org when the Ludax check service is refused (domains instead of the 1.1.1.1 address, which some providers refuse).
- A check still running for the previous proxy is no longer reused after switching.
- Ludax helper: the username stays as pasted (e.g. `resi-lx_…`), the product is taken from its prefix, and a preview shows the exact login sent to the proxy.

## 0.1.1 (beta)

- Name: LudaxProxy Switcher.
- Proxy problems now say what actually happened (for example “the proxy answered but refused to open the connection” instead of “not responding”).
- A single site refused by the proxy, or a failed check by the extension itself, no longer marks a working proxy as down: the extension first confirms with a check through the proxy.
- The tester, popup and report show the exact cause, including refused logins.

## 0.1.0 (unreleased, private beta)

- Proxy profiles: HTTP, HTTPS, SOCKS4, SOCKS5, PAC URL; Direct and System modes.
- Auto switch rules (wildcard / regex), “always / never proxy this site” from the popup.
- Identity check (IP, country, type, network, round trip), WebRTC leak check with Protect / Undo, time zone and language warning, JA4 / HTTP/2 fingerprint.
- Proxy tester for saved and pasted proxies, with guaranteed restore.
- Import: proxy lists, SwitchyOmega / ZeroOmega backups, JSON export / import (passwords optional).
- Ludax helper: build a Ludax login locally with country, state, city and sticky session.
- Proxy failure and login-problem detection (badge, notification); never falls back to direct.
- Dark and light themes, keyboard shortcuts.
