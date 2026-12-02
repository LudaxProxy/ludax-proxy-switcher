---
title: Privacy policy – Ludax Proxy Switcher
permalink: /privacy.html
---

# Privacy policy

_Ludax Proxy Switcher (Chrome extension). Last updated: 2 December 2026._

## Summary

The extension does not collect personal data. It has no analytics, no telemetry, no advertising and no remote code. It does not need an account.

## What stays on your computer

- Your proxy profiles, rules and settings are stored in Chrome's extension storage on your computer.
- Proxy usernames and passwords are stored in Chrome's **local** extension storage only. They are never synced through your Google account and never sent to Ludax Proxy.
- If you turn on “Sync profiles”, profile names, servers, ports, colours and rules (never usernames or passwords) are synced by Chrome between your own browsers. You can turn this off in Settings.

## What is sent over the network, and why

| Destination | When | What it receives |
|---|---|---|
| `api.ludaxproxy.com` (Ludax Proxy) | When the extension checks your connection: after you switch profiles, when you open the popup or report, and in the proxy tester | A normal HTTPS request through your current connection. Like any website, it sees the IP address you connect from, your browser's user agent and TLS/HTTP connection details. The request carries no cookies, no account data and no proxy password. |
| `1.1.1.1` (Cloudflare) | Only when the check above fails | The same kind of request. |
| `stun.cloudflare.com` (Cloudflare) | When the WebRTC check runs | A WebRTC (STUN) request, which shows the address your browser reaches the internet from over UDP. |
| Your proxy servers | Whenever you use them | Your browsing traffic and the proxy login you entered for that server. |

The extension itself stores the result of each check only in Chrome's temporary session storage (cleared when Chrome closes). How Cloudflare handles requests is described in Cloudflare's own privacy policy.

## Links to Ludax Proxy

Some messages in the extension link to pages on ludaxproxy.com. These links carry `utm_` parameters and the referral code `EXTENSION10`, so Ludax Proxy can tell that a visit came from the extension and apply the extension discount. The website handles these like any other visit (see its own privacy policy). The extension shares nothing else. You can hide these messages in Settings (“Hide Ludax offers”).

## Your choices

- Delete any profile or password at any time in the extension.
- Removing the extension deletes all of its stored data from your computer.

## Contact

Questions: open an issue at <https://github.com/LudaxProxy/ludax-proxy-switcher/issues>.
