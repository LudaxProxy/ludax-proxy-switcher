---
title: Time zone and language – LudaxProxy Switcher
description: How LudaxProxy Switcher sets the browser's time zone and language to the proxy's country, so websites don't see a mismatch between your IP and your clock.
---

# Time zone and language

A proxy changes the IP address websites see. Your browser still tells them your own time zone and language, and many sites compare the two: an IP in Germany with a browser set to New York time and US English is a common reason for extra checks, captchas or blocked sign-ups.

LudaxProxy Switcher fixes that mismatch. While a proxy is on, websites see the time zone and language of the proxy's country.

![Settings: time zone and language](https://raw.githubusercontent.com/LudaxProxy/ludax-proxy-switcher/main/marketing/screenshots/options-settings-dark.png)

## What changes

| What websites read | Example with a German IP |
|---|---|
| Time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) | `Europe/Berlin` |
| Local time and UTC offset (`Date`, `getTimezoneOffset()`, `toString()`) | Berlin time, `-60` / `-120` with summer time |
| Language (`navigator.language`, `navigator.languages`) | `de-DE`, `de` |
| Number, date and list formatting (`Intl.*`, `toLocaleString()`) | German formats |
| The `Accept-Language` header sent with every request | `de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7` |

The change is applied to every page and frame before the page's own scripts run, so a page cannot read your real values first.

## Settings

Open the extension's options, then **Settings → Time zone and language**. Time zone and language are set separately, and each has three options:

- **Match the proxy** (default): taken from the country of the proxy's IP, as the identity check found it. For a LudaxProxy profile targeting a US state, the time zone follows the state (for example California → `America/Los_Angeles`). Applied only while a proxy is on; with Direct or System, websites see your real values.
- **Choose**: always the time zone or language you pick, from the full list, whether a proxy is on or not.
- **Off**: never changed.

The card shows what websites see right now. The popup's time zone check and the identity report compare that, not your computer's own settings, with the IP's country.

## Good to know

- Tabs that were already open keep the old values until you reload them.
- Scripts that run inside a page's web workers still see your real time zone and language.
- Chrome's own pages (`chrome://…`) and the Chrome Web Store are never changed: Chrome does not let extensions add scripts there.
- Nothing is read or sent: the script only answers the page's questions about time zone and language. See the [privacy policy](privacy.md).
- Permissions used: `scripting` (the page script) and `declarativeNetRequestWithHostAccess` (the `Accept-Language` header).
