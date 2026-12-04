import { useState } from 'react';
import { t } from '../i18n/t';
import type { MessageKey } from '../i18n/en';
import { isError, type CheckError, type Identity } from '../lib/whoami';
import { checkTz, countryZones, type TzReport } from '../lib/tz-check';
import type { Verdict } from '../lib/webrtc';
import type { WebrtcState } from './hooks';
import type { Health, IdentityState } from '../lib/store';
import type { ActiveMode, Profile } from '../lib/model';
import { explainNetError } from '../lib/net-errors';

/** Time zone / language websites see: the extension's setting when on, else the browser's own. */
export type SpoofNow = { tz: string | null; lang: string | null } | undefined;
export function tzReport(cc: string | null | undefined, spoof: SpoofNow): TzReport {
  const base = spoof?.lang?.split('-')[0];
  const langs = spoof?.lang ? (base === 'en' ? [spoof.lang, 'en'] : [spoof.lang, base!, 'en-US', 'en']) : undefined;
  return checkTz(cc ?? null, spoof?.tz ?? undefined, langs);
}

export function countryName(cc: string | null | undefined, fallback?: string | null): string {
  if (!cc) return fallback ?? '—';
  try {
    return new Intl.DisplayNames([navigator.language, 'en'], { type: 'region' }).of(cc) ?? cc;
  } catch {
    return cc;
  }
}

export function typeLabel(type: Identity['type']): string {
  const key: Record<string, MessageKey> = {
    residential: 'idTypeResidential',
    datacenter: 'idTypeDatacenter',
    mobile: 'idTypeMobile',
    unknown: 'idTypeUnknown',
  };
  return type ? t(key[type] ?? 'idTypeUnknown') : t('idUnavailable');
}

/** A failed check in words; with Chrome's error code (`detail`) it names the real cause. */
export function errorText(e: CheckError['error'] | string, detail?: string): string {
  if (e === 'auth') return t('healthAuth', detail ?? '');
  if (e === 'check_refused') return t('idCheckRefused', detail ?? '');
  if (detail) return explainNetError(detail);
  const map: Record<string, MessageKey> = {
    timeout: 'idErrorTimeout',
    network: 'idErrorNetwork',
    proxy: 'idErrorProxy',
    rate_limited: 'idErrorRate',
    bad_response: 'idErrorBad',
  };
  return t(map[e] ?? 'error');
}

export type ChipTone = 'ok' | 'warn' | 'bad' | '';

export function webrtcTone(v: Verdict | null): ChipTone {
  return v === 'safe' || v === 'off' ? 'ok' : v === 'leak' ? 'bad' : v === 'notice' ? 'warn' : '';
}

export function Chip({ label, value, tone, busy }: { label: string; value: string; tone: ChipTone; busy?: boolean }) {
  return (
    <span className={`chip ${tone}`} title={`${label}: ${value}`}>
      {busy ? <span className="spinner" aria-hidden /> : null}
      <span>{label}</span>
      <b>{value}</b>
    </span>
  );
}

export function StatusChips({
  identity,
  webrtc,
  health,
  spoof,
}: {
  identity: Identity | null;
  webrtc: WebrtcState & { verdict: Verdict | null };
  health: Health;
  spoof?: SpoofNow;
}) {
  const tz = identity ? tzReport(identity.countryCode, spoof) : null;
  const wv = webrtc.verdict;
  return (
    <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
      <Chip
        label={t('chipWebrtc')}
        busy={webrtc.running}
        value={webrtc.running ? '' : wv === 'leak' ? t('stateLeak') : wv === 'notice' ? t('stateNotice') : wv === 'off' ? t('stateOff') : wv === 'safe' ? t('stateOk') : t('stateUnknown')}
        tone={webrtcTone(wv)}
      />
      <Chip
        label={t('chipTimezone')}
        value={!tz || tz.timezone === 'unknown' ? t('stateUnknown') : tz.timezone === 'ok' ? t('stateOk') : t('stateMismatch')}
        tone={!tz || tz.timezone === 'unknown' ? '' : tz.timezone === 'ok' ? 'ok' : 'warn'}
      />
      <Chip label={t('chipFingerprint')} value={identity?.ja4 ? identity.tlsVersion?.replace('TLSv1_', '1.') ?? 'JA4' : t('stateUnknown')} tone={identity?.ja4 ? 'ok' : ''} />
      <Chip
        label={t('chipHealth')}
        value={health.status === 'ok' ? t('stateOk') : t('stateError')}
        tone={health.status === 'ok' ? 'ok' : 'bad'}
      />
    </div>
  );
}

/** The leak sentence: the address WebRTC reveals vs the one websites see. */
export function leakText(webrtc: WebrtcState, identity: Identity | null): string {
  const leaked = webrtc.report?.addresses.find((a) => a.kind === 'public' && a.address !== identity?.ip)?.address ?? '?';
  return t('webrtcLeak', leaked, identity?.ip ?? '?');
}

export function healthMessage(health: Health): string | null {
  if (health.status === 'down') return explainNetError(health.error);
  if (health.status === 'auth') return t('healthAuth', health.server);
  if (health.status === 'conflict') return t('healthConflict');
  return null;
}

/** True when a Ludax login asks for a country the exit IP is not in (likely Chrome's login cache). */
export function staleLogin(state: IdentityState | null, mode: ActiveMode): boolean {
  if (!state || state.mode !== mode || !state.expectedCountry || isError(state.result)) return false;
  return !!state.result.countryCode && state.result.countryCode !== state.expectedCountry;
}

export function dnsNote(mode: ActiveMode, profiles: Profile[]): string {
  if (mode === 'direct') return t('dnsDirect');
  if (mode === 'system') return t('dnsPac');
  const p = profiles.find((x) => x.id === mode);
  if (!p || p.kind !== 'server') return t('dnsPac');
  return t('dnsProxied', p.scheme.toUpperCase());
}

export function TzPanel({ identity, spoof }: { identity: Identity | null; spoof?: SpoofNow }) {
  const r: TzReport | null = identity ? tzReport(identity.countryCode, spoof) : null;
  if (!r || !identity?.countryCode) return <p className="muted">{t('tzUnknown')}</p>;
  const country = countryName(identity.countryCode, identity.country);
  const zones = countryZones(identity.countryCode);
  return (
    <div className="stack tight">
      <p className={r.timezone === 'ok' ? '' : 'soft'}>
        {r.timezone === 'ok' ? t('tzOk', r.timeZone) : t('tzMismatch', r.timeZone, country)}
      </p>
      {r.timezone === 'mismatch' && zones[0] ? <p className="hint">{t('tzHint', zones[0])}</p> : null}
      {spoof?.tz || spoof?.lang ? <p className="hint">{t('tzSetByExt')}</p> : null}
      {r.language !== 'unknown' ? (
        <p className={r.language === 'ok' ? '' : 'soft'}>
          {r.language === 'ok' ? t('langOk', r.languages[0] ?? '') : t('langMismatch', r.languages[0] ?? '')}
        </p>
      ) : null}
    </div>
  );
}

export function FingerprintPanel({ identity }: { identity: Identity | null }) {
  if (!identity?.ja4) return <p className="muted">{t('fpMissing')}</p>;
  const rows: [string, string | null][] = [
    [t('fpJa4'), identity.ja4],
    [t('fpH2'), identity.h2],
    [t('fpTls'), identity.tlsVersion],
    [t('fpHttp'), identity.httpVersion],
    [t('fpProfile'), identity.tlsProfile],
    [t('fpUa'), identity.userAgent],
  ];
  return (
    <div className="stack tight">
      <p className="hint">{t('fpExplain')}</p>
      <dl className="kv">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <Pair key={k} k={k} v={v!} mono />
          ))}
      </dl>
    </div>
  );
}

export function Pair({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <>
      <dt>{k}</dt>
      <dd className={mono ? 'mono' : ''}>{v}</dd>
    </>
  );
}

export function IdentityRows({ identity }: { identity: Identity }) {
  return (
    <dl className="kv">
      <Pair k={t('idIp')} v={identity.ip} mono />
      <Pair k={t('idCountry')} v={`${countryName(identity.countryCode, identity.country)}${identity.countryCode ? ` (${identity.countryCode})` : ''}`} />
      <Pair k={t('idType')} v={typeLabel(identity.type)} />
      <Pair k={t('idNetwork')} v={identity.asOrg ? `${identity.asOrg}${identity.asn ? ` · AS${identity.asn}` : ''}` : t('idUnavailable')} />
      <Pair k={t('idLatency')} v={`${identity.rttMs} ms`} />
      <Pair k={t('idSource')} v={identity.source === 'whoami' ? 'api.ludaxproxy.com' : identity.source === 'ipify' ? 'api.ipify.org' : 'cloudflare.com'} />
    </dl>
  );
}

export function CopyButton({ text, label = t('copy') }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn small"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? t('copied') : label}
    </button>
  );
}

export function reportText(identity: Identity | null, webrtc: WebrtcState & { verdict: Verdict | null }, modeName: string): string {
  const lines = [`LudaxProxy Switcher identity report (${new Date().toISOString()})`, `Mode: ${modeName}`];
  if (identity) {
    lines.push(
      `IP: ${identity.ip}`,
      `Country: ${countryName(identity.countryCode, identity.country)} ${identity.countryCode ?? ''}`.trim(),
      `Type: ${identity.type ?? 'n/a'}`,
      `Network: ${identity.asOrg ?? 'n/a'}${identity.asn ? ` AS${identity.asn}` : ''}`,
      `Round trip: ${identity.rttMs} ms`,
    );
    const tz = checkTz(identity.countryCode);
    lines.push(`Time zone: ${tz.timeZone} (${tz.timezone})`, `Languages: ${tz.languages.join(', ')} (${tz.language})`);
    if (identity.ja4) lines.push(`JA4: ${identity.ja4}`);
    if (identity.h2) lines.push(`HTTP/2: ${identity.h2}`);
    if (identity.tlsVersion) lines.push(`TLS: ${identity.tlsVersion}`);
  }
  lines.push(`WebRTC: ${webrtc.verdict ?? 'n/a'}${webrtc.report ? ` (${webrtc.report.addresses.map((a) => `${a.address} ${a.kind}`).join(', ')})` : ''}`);
  return lines.join('\n');
}
