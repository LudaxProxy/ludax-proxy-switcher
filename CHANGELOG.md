# Changelog

## 0.1.8 (beta)

- **Location requests blocked while a proxy is on** (Settings, on by default). A website that asks for your location (navigator.geolocation) gets the same answer as when you click Block, and the permission reads "denied", so your real position can't give the proxy away. No prompt is shown, and everything is back to normal on Direct. Needs no new permission.
- **Time zone and language follow your IP on Direct and System too**, when a VPN or system proxy outside Chrome puts your IP in another country than your computer's clock. Websites then see that country's time zone, language and Accept-Language header (a US IP no longer shows a Brazilian language), and location requests are blocked. At home nothing changes. The IP is checked again at Chrome start and every few minutes while you browse. "Match the proxy" is now called "Match my IP".
- **Keyboard layout matches the language.** Websites that read the keyboard layout (navigator.keyboard.getLayoutMap) see the layout of the language shown to them, for example US QWERTY with en-US, German QWERTZ with de-DE, French AZERTY with fr-FR, ABNT2 with pt-BR, so a Brazilian keyboard no longer shows behind a US IP.

## 0.1.7 (beta)

- **Fixed: the popup showed a WebRTC leak** although the automatic protection was on. It read Chrome's WebRTC setting only when it opened, so after a switch to a proxy it still showed "Leak … Protect". The popup and the identity report now follow the setting live, and the protection is turned on before the proxy itself.
- LudaxProxy Premium profiles: **pick the network (ISP / ASN)** within the country, beside country, state and city. Search by ISP name or AS number.

## 0.1.6 (beta)

- **Automatic WebRTC protection** (Settings, on by default): while a proxy is on, Chrome sends WebRTC only through the proxy, and goes back to normal on Direct or System. A manual Protect stays until you press Undo, and a setting another extension controls is left alone.
- New Chrome Web Store name: **LudaxProxy: Proxy Switcher & WebRTC Leak Protection**. The toolbar, popup and settings still say LudaxProxy Switcher.

## 0.1.5 (beta)

- “Any country” is now **Worldwide**, with a globe icon, in the country pickers and profile names.
- The extension's pages moved to ludaxproxy.com: product page (ludaxproxy.com/chrome-extension), privacy policy and the page shown after removal. The extension's homepage link points there.
- Profiles: the list on the options page scrolls when there are many, with the add buttons always in view.
- Proxy tester and import: a preview of every supported line format, with examples.
- “Made by LudaxProxy”: the link is shown in purple.
- Docs: a time zone and language guide (docs/time-zone-and-language.md); README with current screenshots.

## 0.1.4 (beta)

- LudaxProxy profiles, redesigned: Normal pool and Premium pool (both residential), each with its own countries, states and cities from LudaxProxy's pools. Searchable pickers with flags: type “u” to jump to the countries starting with U.
- Correct gateway ports: Normal pool HTTP 7777 / SOCKS5 7575, Premium pool HTTP 8080 / SOCKS5 1080 (0.1.3 had them swapped; saved profiles are fixed on update). Choosing SOCKS5 shows its port and address.
- Premium pool: device targeting (Windows, Android, iOS, macOS).
- Sticky or rotating IPs as a clear choice, with quick session lengths.
- No more “restart Chrome”: when a LudaxProxy profile's country or session changes, the extension clears the login Chrome remembers for the gateway, so the new one applies at once.
- Popup: change the country of the LudaxProxy profile in use in one click.
- Time zone and language: while a proxy is on, websites see the time zone, language and Accept-Language of the proxy's country. Each can be set to match the proxy, a fixed choice, or off (Settings).
- “Made by LudaxProxy” links to ludaxproxy.com; the name is LudaxProxy everywhere.

## 0.1.3 (beta)

- Rotating proxies: every check opens a new connection, so “Check again” shows the new IP and location. Chrome used to reuse the same tunnel, and a rotating proxy only changes the IP per connection.
- WebRTC: the check now shows what websites can read. Chrome applies its WebRTC setting to websites but not to extension pages, so after “Protect” the check kept showing a leak that websites no longer see.
- Ludax helper: Residential is on port 8080 and Premium on 7777. Profiles saved on the old default ports are moved automatically.
- Ludax helper: a Protocol choice. HTTP is used in Chrome; SOCKS5 (Residential 1080, Premium 7575) is for apps and code, with ready snippets. Chrome cannot send a login to SOCKS5 proxies.
- Screenshots use example addresses only.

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
