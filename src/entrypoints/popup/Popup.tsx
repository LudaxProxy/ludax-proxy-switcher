import { useEffect, useState } from 'react';
import { t } from '../../i18n/t';
import logo from '../../assets/logo-256.png';
import { send, useExtState, useTheme, useWebrtc, useWebrtcPolicy } from '../../ui/hooks';
import { siteUrl } from '../../lib/links';
import {
  countryName,
  errorText,
  healthMessage,
  leakText,
  staleLogin,
  StatusChips,
  typeLabel,
} from '../../ui/diagnostics';
import { OfferCard } from '../../ui/offer';
import { ludaxNewIp, ludaxSetCountry, openOptions } from '../../ui/actions';
import { Combo, Flag } from '../../ui/combo';
import { useCountryOptions, useGeo } from '../../ui/geo-hooks';
import { ludaxName } from '../../ui/ludax-name';
import { isError, type Identity } from '../../lib/whoami';
import { addSiteRule, siteHost } from '../../lib/site-rules';
import { writeLocal } from '../../lib/store';
import type { Profile } from '../../lib/model';

function kindLabel(p: Profile): string {
  if (p.kind === 'server') return `${p.scheme.toUpperCase()} · ${p.host}:${p.port}`;
  if (p.kind === 'pac') return t('kindPac');
  const n = p.rules.length;
  return `${t('kindSwitch')} · ${n === 1 ? t('ruleCountOne') : t('ruleCount', n)}`;
}

export function Popup() {
  const state = useExtState();
  useTheme(state?.local.settings);
  const [host, setHost] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [useSwitch, setUseSwitch] = useState<string | null>(null);
  /** The IP before "New IP", to spot Chrome still using the old (cached) login. */
  const [ipBeforeNewIp, setIpBeforeNewIp] = useState<{ ip: string; at: number } | null>(null);

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => setHost(siteHost(tab?.url)));
  }, []);

  const local = state?.local;
  const session = state?.session;
  const idState = session?.identity && session.identity.mode === local?.mode ? session.identity : null;
  const identity: Identity | null = idState && !isError(idState.result) ? idState.result : null;
  const idError = idState && isError(idState.result) ? idState.result : null;
  const { policy, protect, undo, protectedNow } = useWebrtcPolicy();
  const webrtc = useWebrtc(identity, policy.value);

  // Ask the worker for a fresh check when the popup opens without one for this mode.
  useEffect(() => {
    if (state && !idState && !checking) {
      setChecking(true);
      void send({ type: 'check' }).finally(() => setChecking(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.local.mode, !!idState]);

  if (!local || !session) return <div className="pop" aria-busy="true" />;

  const active = local.profiles.find((p) => p.id === local.mode);
  const on = local.mode !== 'direct';
  const modeName = local.mode === 'direct' ? t('modeDirect') : local.mode === 'system' ? t('modeSystem') : active?.name ?? '';
  const problem = healthMessage(session.health);
  const stale =
    staleLogin(idState, local.mode) ||
    (!!ipBeforeNewIp && !!identity && identity.checkedAt > ipBeforeNewIp.at && identity.ip === ipBeforeNewIp.ip);

  const recheck = async () => {
    setChecking(true);
    await send({ type: 'retry' });
    setChecking(false);
    void webrtc.rerun();
  };

  const siteRule = async (action: 'proxy' | 'bypass') => {
    if (!host) return;
    const r = addSiteRule(local.profiles, local.mode, local.counters?.lastProxyMode ?? null, host, action, t('kindSwitch'));
    if (!r.ok) {
      setNote(r.reason === 'no_server' ? t('popupAddFirst') : t('popupNoSiteHere'));
      return;
    }
    await writeLocal({ profiles: r.profiles });
    setNote(t('popupSiteAdded', r.switchName));
    setUseSwitch(r.switchId);
  };

  return (
    <main className="pop">
      <header className="pop-head">
        <img src={logo} alt="" />
        <span className="title grow">{t('appName')}</span>
        <button type="button" className="btn icon ghost" title={t('popupOptions')} aria-label={t('popupOptions')} onClick={() => openOptions()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </header>

      <section className={`status ${on ? 'on' : ''}`} aria-live="polite">
        <div className="row between">
          <div className="grow">
            <div className="muted" style={{ fontSize: 12 }}>{on ? t('popupOn') : t('popupOff')}</div>
            <div className="mode truncate">{modeName}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={on ? t('popupOn') : t('popupOff')}
            className="switch big"
            disabled={!on && !local.profiles.length}
            onClick={() => void send({ type: 'toggle' })}
          />
        </div>
        {identity ? (
          <div className="stack tight">
            <div className="ipline">
              {identity.countryCode ? (
                <span className="cc">
                  <Flag cc={identity.countryCode} size={16} /> {identity.countryCode}
                </span>
              ) : null}
              <span className="ip">{identity.ip}</span>
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {countryName(identity.countryCode, identity.country)} · {typeLabel(identity.type)}
              {identity.asOrg ? ` · ${identity.asOrg}` : ''} · {identity.rttMs} ms
            </div>
          </div>
        ) : idError ? (
          // The red alert below already explains a proxy problem; don't say it twice.
          problem ? null : (
            <p className={idError.error === 'check_refused' ? 'hint' : 'err'}>{errorText(idError.error, idError.detail)}</p>
          )
        ) : (
          <div className="row muted">
            <span className="spinner" aria-hidden /> {t('popupChecking')}
          </div>
        )}
        {active?.kind === 'server' && active.ludax && local.secrets[active.id]?.baseUser ? (
          <LudaxLocation
            pool={active.ludax.product}
            country={active.ludax.country}
            onPick={(cc) => {
              setIpBeforeNewIp(identity ? { ip: identity.ip, at: Date.now() } : null);
              void ludaxSetCountry(active.id, cc, (p) => (/^(Ludax|LudaxProxy)/.test(active.name) ? ludaxName(p.ludax!.product, cc) : p.name));
            }}
          />
        ) : null}
        <StatusChips identity={identity} webrtc={webrtc} health={session.health} spoof={session.spoof} />
      </section>

      {problem ? (
        <div className="alert bad" role="alert">
          <span>{problem}</span>
          {session.health.status !== 'conflict' ? <span className="hint">{t('healthNeverDirect')}</span> : null}
          {session.health.status !== 'conflict' ? (
            <div className="row">
              <button type="button" className="btn small" onClick={() => void send({ type: 'setMode', mode: 'direct' })}>
                {t('healthSwitchDirect')}
              </button>
              <button type="button" className="btn small" onClick={() => void recheck()}>
                {t('healthRetry')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {stale ? <div className="alert warn" role="alert">{t('healthStaleLogin')}</div> : null}
      {webrtc.verdict === 'leak' ? (
        <div className="alert bad" role="alert">
          <span>{leakText(webrtc, identity)}</span>
          <span className="hint">{t('webrtcProtectHint')}</span>
          <div className="row">
            {policy.controllable ? (
              <button type="button" className="btn small primary" onClick={() => void protect().then(webrtc.rerun)}>
                {t('webrtcProtect')}
              </button>
            ) : (
              <span className="hint">{t('webrtcControlledElsewhere')}</span>
            )}
            <a className="btn small ghost" href={siteUrl('webrtcTest', 'popup_leak')} target="_blank" rel="noreferrer">
              {t('learnMore')}
            </a>
          </div>
        </div>
      ) : protectedNow && policy.ours && webrtc.verdict === 'safe' ? (
        <div className="row hint">
          <span className="chip ok">{t('webrtcProtected')}</span>
          <button type="button" className="btn small ghost" onClick={() => void undo().then(webrtc.rerun)}>
            {t('webrtcUndo')}
          </button>
        </div>
      ) : null}

      {/* The leak has its own alert above, so the offer card never repeats it. */}
      <OfferCard local={local} identity={identity} webrtc={null} />

      <div className="section-label">{t('popupProfiles')}</div>
      <div className="plist" role="radiogroup" aria-label={t('popupProfiles')}>
        {[
          { id: 'direct', name: t('modeDirect'), sub: t('modeDirectHint'), color: '#8b8fa3' },
          { id: 'system', name: t('modeSystem'), sub: t('modeSystemHint'), color: '#475569' },
          ...local.profiles.map((p) => ({ id: p.id, name: p.name, sub: kindLabel(p), color: p.color })),
        ].map((item) => {
          const selected = local.mode === item.id;
          const profile = local.profiles.find((p) => p.id === item.id);
          const ludax = profile?.kind === 'server' && profile.ludax?.sticky;
          return (
            <div key={item.id} className="row" style={{ gap: 4 }}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                className="pitem"
                onClick={() => void send({ type: 'setMode', mode: item.id })}
              >
                <span className="dot" style={{ background: item.color }} />
                <span className="grow truncate">
                  {item.name}
                  <span className="sub truncate">{item.sub}</span>
                </span>
                {selected ? <span className="tick" aria-hidden>✓</span> : null}
              </button>
              {selected && ludax ? (
                <button
                  type="button"
                  className="btn small"
                  title={t('ludaxNewIp')}
                  onClick={async () => {
                    if (identity) setIpBeforeNewIp({ ip: identity.ip, at: Date.now() });
                    if (await ludaxNewIp(item.id)) setNote(t('ludaxNewIpDone'));
                  }}
                >
                  {t('ludaxNewIp')}
                </button>
              ) : null}
            </div>
          );
        })}
        {!local.profiles.length ? (
          <button type="button" className="btn primary" style={{ marginTop: 6 }} onClick={() => openOptions('new')}>
            {t('popupAddFirst')}
          </button>
        ) : null}
      </div>

      {host && local.profiles.some((p) => p.kind === 'server') ? (
        <>
          <div className="section-label">{t('popupThisSite')}</div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn small" onClick={() => void siteRule('proxy')}>
              {t('popupProxySite', host)}
            </button>
            <button type="button" className="btn small" onClick={() => void siteRule('bypass')}>
              {t('popupBypassSite', host)}
            </button>
          </div>
        </>
      ) : null}
      {note ? (
        <div className="row" role="status">
          <p className="hint grow">{note}</p>
          {useSwitch && useSwitch !== local.mode ? (
            <button type="button" className="btn small" onClick={() => void send({ type: 'setMode', mode: useSwitch })}>
              {t('profUse')}
            </button>
          ) : null}
        </div>
      ) : null}

      <footer className="foot">
        <button type="button" className="btn small ghost" onClick={() => openOptions('report')}>
          {t('popupReport')}
        </button>
        <button type="button" className="btn small ghost" disabled={checking} onClick={() => void recheck()}>
          {checking ? <span className="spinner" aria-hidden /> : null}
          {t('popupRecheck')}
        </button>
        <button type="button" className="btn small ghost" onClick={() => openOptions('help')}>
          {t('popupHelp')}
        </button>
      </footer>
    </main>
  );
}

/** Quick country switch for the LudaxProxy profile in use. */
function LudaxLocation({ pool, country, onPick }: { pool: 'residential' | 'premium'; country: string; onPick: (cc: string) => void }) {
  const geo = useGeo(pool);
  const options = useCountryOptions(geo, t('ludaxAnyCountry'));
  return (
    <div className="lx-quick">
      <span className="muted">{t('popupLocation')}</span>
      <Combo compact label={t('popupLocation')} options={options} value={country} onChange={onPick} placeholder={geo ? t('ludaxAnyCountry') : t('loading')} searchPlaceholder={t('ludaxSearchCountry')} emptyText={t('ludaxNoMatch')} />
    </div>
  );
}
