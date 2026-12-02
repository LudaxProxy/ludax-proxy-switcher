# Phase 0 findings (2 December 2026)

All checks were read-only against LudaxProxy systems. The LudaxProxy repository and production were not changed.

## Existing public endpoint: `https://api.ludaxproxy.com/whoami`

- Works without login. `access-control-allow-origin: *`, `cache-control: no-store`.
- Plain response: `ip`, `country`, `type` (residential / datacenter / mobile / unknown), `tls_profile`, `latency_ms`.
- `?full=1` adds `debug` with `ja4`, `h2` (HTTP/2 only), `tls_version`, `alpn`, `http_version`, `country_code`, `asn`, `as_org`, `user_agent`. This block depends on a server setting; the extension treats it as optional.
- Server-side limit (read from config, not tested): 50 requests/s per IP. The extension caches results and runs one check at a time; the tester paces 300 ms between proxies. No load was generated.
- Fallback `https://1.1.1.1/cdn-cgi/trace` returns `ip=` and `loc=`.

## Links

Verified with a browser user agent (plain curl gets Cloudflare's 403): `/`, `/pricing`, `/signup`, `/tools`, `/tools/webrtc-leak-test`, `/tools/ip-lookup`, `/tools/ipv6-checker`, `/tools/tls-proxy`, `/products`, `/products/residential-proxies`, `/products/residential-tls-proxies` return 200. **`/products/premium-proxies` returns 404**: the extension never links to it. The list lives in `src/lib/links.ts`; re-verify before launch.

## Ludax login format

Mirrored from the Ludax dashboard's Generate tool (read-only): user `resi-<USER>` / `premium-<USER>`, password `<PASS>[-session-<hex>-time-<1..1000>][-country-<cc>[-state-<[a-z0-9]{1,40}>][-city-<[a-z0-9_]{1,60}>]]`; Premium needs a state before a city. Gateway `gw.ludaxproxy.com`, HTTP ports 7777 (residential) and 8080 (premium) at the time; since 0.1.3 the defaults are 8080 (residential) and 7777 (premium), SOCKS5 1080 and 7575, per the owner.

## Chrome behaviour (measured in Chromium with the built extension, `tests/e2e`)

| Question | Result |
|---|---|
| Does Chrome resend an old proxy login after the password changes on the same host:port? | **Yes.** The proxy saw only the first login; the country stayed the same. Chrome keeps the login until restart. |
| Does Chrome ask again after a wrong login? | It asks once per connection; after our answer is refused it fails the request with `ERR_TUNNEL_CONNECTION_FAILED` rather than asking a third time. The extension reports this as a login problem. |
| Is `onAuthRequired` (asyncBlocking + `webRequestAuthProvider`) answered after the worker restarts? | Yes. |
| Are a website's own Basic-auth prompts left alone? | Yes (`isProxy` is false; nothing is sent). |
| Worker stopped in the middle of a proxy test | The next wake clears the leftover test record and restores the user's mode. |
| Dead proxy | Requests fail; nothing goes direct. |
| WebRTC check in the popup / options page | Works without the `offscreen` permission. |

## Consequence: Chrome's login cache

Changing the Ludax country or session for a server Chrome already logged in to does not take effect until Chrome restarts. Fixing this needs the gateway's cooperation (for example extra hostnames), which is out of scope (no infrastructure changes). The extension therefore:

- states it in the Ludax helper, Help and README;
- after every switch, compares the country the login asks for with the country the check reports, and shows “restart Chrome to apply” when they differ;
- after “New IP”, shows the same message when the IP did not change.
