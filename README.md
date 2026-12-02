<p align="center">
  <img src="src/assets/logo-256.png" width="96" alt="LudaxProxy Switcher logo">
</p>

<h1 align="center">LudaxProxy Switcher</h1>

<p align="center">
  A free, open-source proxy switcher for Chrome, with a built-in leak and identity check.<br>
  Works with any HTTP, HTTPS or SOCKS proxy. No account, no analytics.
</p>

<p align="center">
  <img src="marketing/screenshots/popup-dark.png" width="300" alt="The popup: active proxy, exit IP, country, connection type and leak checks">
</p>

## Features

- **One-click switching** between Direct, System and your own proxy profiles (HTTP, HTTPS, SOCKS4, SOCKS5, PAC URL).
- **Auto switch rules**: send chosen sites through a proxy, or never through one. Host wildcards and regular expressions, in order. Add the current site from the popup.
- **Identity check**: exit IP, country, connection type (residential, datacenter or mobile), network (ASN), round trip, all in the popup.
- **WebRTC leak check** with a one-click **Protect** (Chrome's “disable non-proxied UDP” setting), and Undo.
- **Time zone and language warning** when they do not fit the IP's country.
- **TLS and HTTP fingerprint** (JA4, HTTP/2) as the check server saw your browser.
- **Proxy tester**: test saved or pasted proxies one at a time without disturbing your browsing.
- **Import**: paste lists (`host:port`, `host:port:user:pass`, `user:pass@host:port`, with or without `scheme://`), bring your **SwitchyOmega / ZeroOmega** backup, or export and import JSON.
- **Safe by default**: if a proxy fails, traffic is blocked and you are told. It is never sent without the proxy behind your back.
- **Ludax helper**: Ludax customers paste their dashboard login and pick country, state, city and sticky session. The login is built locally.
- Keyboard shortcuts (Alt+Shift+P on/off, Alt+Shift+N next profile), light and dark theme, keyboard and screen-reader friendly.

## Privacy

The extension has **no analytics, no telemetry and no remote code**. It contacts:

| Destination | When | What it receives |
|---|---|---|
| `api.ludaxproxy.com/whoami` | Identity check, proxy tester | Your visible IP and your browser's TLS/HTTP details, through your current connection |
| `cloudflare.com/cdn-cgi/trace`, then `api.ipify.org` | Only if the check above fails, in that order | The same kind of data |
| `stun.cloudflare.com` | WebRTC check | A WebRTC (STUN) request |
| Your proxy servers | Whenever you use them | Your traffic and your proxy login |

Proxy passwords are stored only in Chrome's local extension storage on your computer. They are never synced, never included in exports unless you tick the box, and only given to the proxy server they belong to, never to a website's login prompt. Full policy: [docs/privacy.md](docs/privacy.md).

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
| `activeTab` | To read the current site's name when you click “Always / Never proxy this site” |

## Limitations

- **Chrome cannot log in to SOCKS proxies.** SOCKS without a login works.
- **Chrome keeps a proxy login until it restarts.** If you change the username or password for a server you already used (for example a different Ludax country or session), Chrome may keep using the old one. The extension checks the result after each switch and tells you when to restart.
- **Ludax TLS plans** re-sign HTTPS with Ludax's own certificate, so they are for code, not for browsing. The Ludax helper shows ready-made snippets.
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

GPL-3.0. See [LICENSE](LICENSE). The Ludax name and logo are trademarks of LudaxProxy and are not covered by the licence. See [TRADEMARK.md](TRADEMARK.md).

Made by [LudaxProxy](https://ludaxproxy.com/?utm_source=github&utm_medium=readme&utm_campaign=extension).
