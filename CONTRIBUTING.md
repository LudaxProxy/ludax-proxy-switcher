# Contributing

Thanks for helping. A few rules keep the extension safe and small:

1. **Never send traffic direct on a failure.** Any change to the proxy engine must keep the “block, then tell the user” behaviour (see `src/lib/pac.ts` and `src/lib/engine.ts`).
2. **Proxy logins go only to the matching proxy.** Never answer a non-proxy login prompt; never sync, log or send passwords anywhere.
3. **No analytics, telemetry or remote code.** New network destinations must be listed in `docs/privacy.md` and the README.
4. **Strings** go in `src/i18n/en.ts` (other languages in `src/i18n/<lang>.json`).
5. **Tests**: `npm run verify` (typecheck, unit tests, build) and `npm run test:e2e` must pass. End-to-end tests only use the local servers in `tests/fixtures/`.

Open an issue before large changes. By contributing you agree your contribution is licensed under GPL-3.0.
