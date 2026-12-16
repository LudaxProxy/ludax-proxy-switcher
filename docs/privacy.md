---
title: Privacy policy – LudaxProxy Switcher
permalink: /privacy.html
description: Privacy policy of the LudaxProxy Switcher Chrome extension. The current version is on ludaxproxy.com.
canonical_url: https://ludaxproxy.com/chrome-extension/privacy
sitemap: false
---

# Privacy policy

_LudaxProxy Switcher (Chrome extension). Last updated: 16 December 2026._

## Summary

The extension does not collect personal data. It has no analytics, no telemetry, no advertising and no remote code. It does not need an account.

## What stays on your computer

- Your proxy profiles, rules and settings are stored in Chrome's extension storage on your computer.
- Proxy usernames and passwords are stored in Chrome's **local** extension storage only. They are never synced through your Google account and never sent to LudaxProxy.
- If you turn on “Sync profiles”, profile names, servers, ports, colours and rules (never usernames or passwords) are synced by Chrome between your own browsers. You can turn this off in Settings.

## What is sent over the network, and why

| Destination | When | What it receives |
|---|---|---|
| `api.ludaxproxy.com` (LudaxProxy) | When the extension checks your connection: after you switch profiles, when you open the popup or report, and in the proxy tester; on Direct or System with the time zone or language set to match your IP, also when Chrome starts and every few minutes while you browse | A normal HTTPS request through your current connection. Like any website, it sees the IP address you connect from, your browser's user agent and TLS/HTTP connection details. The request carries no cookies, no account data and no proxy password. |
| `cloudflare.com` (Cloudflare), then `api.ipify.org` (ipify) | Only when the check above fails, in that order | The same kind of request. |
| `stun.cloudflare.com` (Cloudflare) | When the WebRTC check runs | A WebRTC (STUN) request, which shows the address your browser reaches the internet from over UDP. |
| Your proxy servers | Whenever you use them | Your browsing traffic and the proxy login you entered for that server. |

The extension itself stores the result of each check only in Chrome's temporary session storage (cleared when Chrome closes). How Cloudflare and ipify handle requests is described in their own privacy policies.

## Time zone and language

While it is on (Settings → Time zone and language), the extension adds a small script to the web pages you open, before their own scripts, so they see the time zone and language you chose (by default, those of your IP's country: while a proxy is on, or on Direct and System when a VPN puts your IP in another country than your computer's clock), and it sets the matching `Accept-Language` header. The script only changes what the page's date, language, number and keyboard layout functions report and, while the location block is on (Settings), answers the page's location requests with "denied". It reads nothing from pages and sends nothing anywhere.

## Saved proxy logins

When you change the login of the LudaxProxy gateway (for example a new country or session), the extension asks Chrome to clear the browsing data of the gateway's own address. That removes the login Chrome remembers for it, nothing else.

## Links to LudaxProxy

Some messages in the extension link to pages on ludaxproxy.com. These links carry `utm_` parameters and the referral code `EXTENSION10`, so LudaxProxy can tell that a visit came from the extension and apply the extension discount. The website handles these like any other visit (see its own privacy policy). The extension shares nothing else. You can hide these messages in Settings (“Hide LudaxProxy offers”).

## Your choices

- Delete any profile or password at any time in the extension.
- Removing the extension deletes all of its stored data from your computer.

## Contact

Questions: open an issue at <https://github.com/LudaxProxy/ludax-proxy-switcher/issues>.
