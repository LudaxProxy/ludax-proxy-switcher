<p align="center">
  <img src="src/assets/logo-256.png" width="96" alt="LudaxProxy Switcher logo">
</p>

<h1 align="center">LudaxProxy Switcher</h1>

<p align="center">
  A free, open-source proxy switcher for Chrome, with a built-in leak and identity check.<br>
  Works with any HTTP, HTTPS or SOCKS proxy. No account, no analytics.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/ludaxproxy-switcher/enkmkgpplmgdpdolflemmnkhkpnmngpi?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=extension"><img src="https://img.shields.io/badge/Chrome_Web_Store-Add_to_Chrome-7c3aed?logo=googlechrome&amp;logoColor=white" alt="Add to Chrome from the Chrome Web Store"></a>
  <a href="https://chromewebstore.google.com/detail/ludaxproxy-switcher/enkmkgpplmgdpdolflemmnkhkpnmngpi?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=extension"><img src="https://img.shields.io/chrome-web-store/v/enkmkgpplmgdpdolflemmnkhkpnmngpi?label=version&amp;color=7c3aed" alt="Chrome Web Store version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-7c3aed" alt="License: GPL-3.0"></a>
</p>

<p align="center">
  <a href="https://ludaxproxy.com/chrome-extension?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=extension"><b>Product page</b></a> ·
  <a href="https://chromewebstore.google.com/detail/ludaxproxy-switcher/enkmkgpplmgdpdolflemmnkhkpnmngpi?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=extension">Chrome Web Store</a> ·
  <a href="docs/time-zone-and-language.md">Time zone and language</a> ·
  <a href="https://ludaxproxy.com/chrome-extension/privacy">Privacy</a>
</p>

<p align="center">
  <img src="marketing/screenshots/popup-protected-dark.png" width="300" alt="The popup with every check passing: WebRTC OK, time zone OK, TLS 1.3, proxy OK">
  <img src="marketing/screenshots/popup-location-dark.png" width="300" alt="The popup's country picker: type to search, with flags">
</p>

## Features

- **One-click switching** between Direct, System and your own proxy profiles (HTTP, HTTPS, SOCKS4, SOCKS5, PAC URL).
- **Auto switch rules**: send chosen sites through a proxy, or never through one. Host wildcards and regular expressions, in order. Add the current site from the popup.
- **Identity check**: exit IP, country, connection type (residential, datacenter or mobile), network (ASN), round trip, all in the popup.
- **WebRTC leak check** with a one-click **Protect** (Chrome's “disable non-proxied UDP” setting), and Undo.
- **Time zone, language and keyboard match**: websites see the time zone, language, `Accept-Language` and keyboard layout of your IP's country: while a proxy is on, and on Direct or System when a VPN puts your IP in another country. Each can be set to match your IP, a fixed choice, or off.
- **Location block**: while a proxy is on, websites that ask for your location get “denied”, as if you had clicked Block, with no prompt.
- **TLS and HTTP fingerprint** (JA4, HTTP/2) as the check server saw your browser.
- **Proxy tester**: test saved or pasted proxies one at a time without disturbing your browsing.
- **Import**: paste lists (`host:port`, `host:port:user:pass`, `user:pass@host:port`, with or without `scheme://`), bring your **SwitchyOmega / ZeroOmega** backup, or export and import JSON.
- **Safe by default**: if a proxy fails, traffic is blocked and you are told. It is never sent without the proxy behind your back.
- **LudaxProxy profiles**: LudaxProxy customers paste their dashboard login, pick the Normal or Premium pool, a country (with flags and search), state, city, device (Premium) and sticky or rotating IPs. The login is built locally, changes apply without restarting Chrome, and the popup switches country in one click.
- Keyboard shortcuts (Alt+Shift+P on/off, Alt+Shift+N next profile), light and dark theme, keyboard and screen-reader friendly.

## WebRTC leak protection

WebRTC can show websites your real IP address even while a proxy is on. The popup checks it the way websites see it, and **Protect** turns on Chrome's own “disable non-proxied UDP” setting in one click (**Undo** turns it off).

| Before: WebRTC leaks your real address | After Protect: WebRTC OK |
|---|---|
| <img src="marketing/screenshots/popup-dark.png" width="300" alt="The popup warning that WebRTC reveals another address than the proxy"> | <img src="marketing/screenshots/popup-protected-dark.png" width="300" alt="The popup after Protect: WebRTC OK and Protection on"> |

Addresses in the screenshots are examples.

## Time zone, language, keyboard and location

A proxy changes your IP, but your browser still tells websites your own time zone, language, keyboard layout and location. Many sites compare the two, and a mismatch (a German IP with New York time and US English) is a common reason for captchas and blocked sign-ups.

While a proxy is on, LudaxProxy Switcher shows websites the **time zone, local time, language, number and date formats, `Accept-Language` header and keyboard layout of the proxy's country**, before any page script runs, and answers their **location requests with “denied”**. Time zone and language are set separately in **Settings**:

- **Match my IP** (default): follows the country of the IP websites see (and the US state, for LudaxProxy profiles). Always while a proxy is on; on Direct or System only when a VPN or system proxy puts your IP in another country than your computer's clock, so at home nothing changes.
- **Choose**: always the time zone or language you pick.
- **Off**: never changed.

The location block is its own checkbox in Settings (on by default). Reload tabs that were already open. Details: [docs/time-zone-and-language.md](docs/time-zone-and-language.md).

## Screenshots

| | |
|---|---|
| ![LudaxProxy profile: pool, protocol, location and rotation](marketing/screenshots/options-profiles-us-dark.png) | ![Country picker with flags and search](marketing/screenshots/options-country-picker-dark.png) |
| ![Settings: time zone and language](marketing/screenshots/options-settings-dark.png) | ![Identity report: IP, WebRTC, time zone, fingerprint](marketing/screenshots/options-report-dark.png) |
| ![Proxy tester with the supported list formats](marketing/screenshots/options-tester-dark.png) | ![Auto switch rules](marketing/screenshots/options-profiles-auto-dark.png) |

## Install

**From the Chrome Web Store (recommended):** open [LudaxProxy Switcher on the Chrome Web Store](https://chromewebstore.google.com/detail/ludaxproxy-switcher/enkmkgpplmgdpdolflemmnkhkpnmngpi?utm_source=github&utm_medium=readme&utm_campaign=extension), click **Add to Chrome**, then **Add extension**. Chrome keeps it up to date. Pin it from the puzzle icon so its badge shows the country you browse from.

**By hand** (if the store listing is not offered in your country, or to try a pre-release): download the zip from [Releases](https://github.com/LudaxProxy/ludax-proxy-switcher/releases), unzip it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the unzipped folder (the one with `manifest.json`). A copy loaded this way does not update by itself.

## Privacy

The extension has **no analytics, no telemetry and no remote code**. It contacts:

| Destination | When | What it receives |
|---|---|---|
| `api.ludaxproxy.com/whoami` | Identity check, proxy tester; on Direct or System with matching on, also at Chrome start and every few minutes while you browse | Your visible IP and your browser's TLS/HTTP details, through your current connection |
| `cloudflare.com/cdn-cgi/trace`, then `api.ipify.org` | Only if the check above fails, in that order | The same kind of data |
| `stun.cloudflare.com` | WebRTC check | A WebRTC (STUN) request |
| Your proxy servers | Whenever you use them | Your traffic and your proxy login |

Proxy passwords are stored only in Chrome's local extension storage on your computer. They are never synced, never included in exports unless you tick the box, and only given to the proxy server they belong to, never to a website's login prompt. Full policy: [ludaxproxy.com/chrome-extension/privacy](https://ludaxproxy.com/chrome-extension/privacy) (source: [docs/privacy.md](docs/privacy.md)).

## Permissions

| Permission | Why |
|---|---|
| `proxy` | To apply the profile you choose |
| `webRequest`, `webRequestAuthProvider`, host access `<all_urls>` | To answer your proxy's login prompt and to notice when the proxy stops working. Chrome only lets extensions do this with access to all sites. The extension does not read or change page content. |
| `privacy` | For the WebRTC Protect button |
| `storage` | To keep your profiles and settings |
| `alarms` | To restore your setting if a proxy test is interrupted |
| `offscreen` | To run each connection check over a new connection, so rotating proxies show their new IP |
| `notifications` | To tell you when the proxy stops working (can be turned off) |
| `scripting` | To show websites the time zone, language and keyboard layout you chose and block their location requests (a script added to pages before their own; it reads nothing and sends nothing) |
| `declarativeNetRequestWithHostAccess` | To send the matching `Accept-Language` header |
| `browsingData` | To clear Chrome's saved login for the LudaxProxy gateway when you change its country or session, so no restart is needed |
| `activeTab` | To read the current site's name when you click “Always / Never proxy this site” |

## Limitations

- **Chrome cannot log in to SOCKS proxies.** SOCKS without a login works.
- **Chrome keeps a proxy login until it restarts.** For the LudaxProxy gateway and proxies given by IP address, the extension clears that saved login when you change it (it removes the browsing data of the proxy's own address only), so the change applies at once. For other proxies, restart Chrome after changing the login of a server you already used; the extension tells you when the result does not match.
- **Time zone, language and keyboard layout** are changed for web pages, not inside a page's web workers. The keyboard layout comes from standard tables (US, UK, German, Swiss, French, Spanish, Italian, Portuguese, Brazilian, Nordic, Turkish; others get US, as Chrome reports for non-Latin layouts).
- **LudaxProxy TLS plans** re-sign HTTPS with LudaxProxy's own certificate, so they are for code, not for browsing. LudaxProxy profiles show ready-made snippets.
- Fingerprint figures are diagnostics from the check server. They do not promise how any website treats you.
- The extension explains how DNS is handled for each proxy type but does not run a DNS leak test.

## Build from source

```sh
npm install
npm run build        # unpacked extension in .output/chrome-mv3
npm run zip          # store zip in .output/
npm test             # unit tests
npm run test:e2e     # end-to-end tests in Chromium, against local test servers only
```

Load `.output/chrome-mv3` at `chrome://extensions` with Developer mode on.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

## Licence

GPL-3.0. See [LICENSE](LICENSE). The LudaxProxy name and logo are trademarks of LudaxProxy and are not covered by the licence. See [TRADEMARK.md](TRADEMARK.md).

Made by [LudaxProxy](https://ludaxproxy.com/?utm_source=github&utm_medium=readme&utm_campaign=extension).
