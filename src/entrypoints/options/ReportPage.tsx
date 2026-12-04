import { useState } from 'react';
import { t } from '../../i18n/t';
import type { LocalState, SessionState } from '../../lib/store';
import { isError, type Identity } from '../../lib/whoami';
import { siteUrl } from '../../lib/links';
import { send, useWebrtc, useWebrtcPolicy } from '../../ui/hooks';
import {
  CopyButton,
  dnsNote,
  errorText,
  FingerprintPanel,
  healthMessage,
  IdentityRows,
  leakText,
  reportText,
  staleLogin,
  TzPanel,
} from '../../ui/diagnostics';

export function ReportPage({ local, session }: { local: LocalState; session: SessionState }) {
  const idState = session.identity && session.identity.mode === local.mode ? session.identity : null;
  const identity: Identity | null = idState && !isError(idState.result) ? idState.result : null;
  const { policy, protect, undo, protectedNow } = useWebrtcPolicy();
  const webrtc = useWebrtc(identity, policy.value);
  const [busy, setBusy] = useState(false);
  const modeName =
    local.mode === 'direct' ? t('modeDirect') : local.mode === 'system' ? t('modeSystem') : local.profiles.find((p) => p.id === local.mode)?.name ?? '';
  const problem = healthMessage(session.health);

  const recheck = async () => {
    setBusy(true);
    await send({ type: 'retry' });
    await webrtc.rerun();
    setBusy(false);
  };

  return (
    <>
      <header className="page-head">
        <div className="row between">
          <h1>{t('reportTitle')}</h1>
          <div className="row">
            <button type="button" className="btn" disabled={busy} onClick={() => void recheck()}>
              {busy ? <span className="spinner" aria-hidden /> : null}
              {t('popupRecheck')}
            </button>
            <CopyButton text={reportText(identity, webrtc, modeName)} label={t('reportCopy')} />
          </div>
        </div>
        <p className="hint">{t('reportPrivacy')}</p>
      </header>
      <div className="stack" style={{ gap: 14 }}>
        {problem ? <div className="alert bad" role="alert">{problem}</div> : null}
        {staleLogin(idState, local.mode) ? <div className="alert warn" role="alert">{t('healthStaleLogin')}</div> : null}

        <section className="card stack">
          <div className="row between">
            <h2>{modeName}</h2>
          </div>
          {identity ? (
            <>
              <IdentityRows identity={identity} />
              {identity.source === 'trace' ? <p className="hint">{t('idFallbackNote')}</p> : null}
            </>
          ) : idState && isError(idState.result) ? (
            <p className="err">{errorText(idState.result.error, idState.result.detail)}</p>
          ) : (
            <div className="row muted"><span className="spinner" aria-hidden />{t('popupChecking')}</div>
          )}
        </section>

        <section className="card stack">
          <h2>{t('webrtcTitle')}</h2>
          {webrtc.running ? (
            <div className="row muted"><span className="spinner" aria-hidden />{t('webrtcRunning')}</div>
          ) : (
            <p className={webrtc.verdict === 'leak' ? 'err' : ''}>
              {webrtc.verdict === 'safe'
                ? t('webrtcSafe')
                : webrtc.verdict === 'leak'
                  ? leakText(webrtc, identity)
                  : webrtc.verdict === 'notice'
                    ? t('webrtcNotice')
                    : webrtc.verdict === 'off'
                      ? t('webrtcOff')
                      : t('webrtcUnknown')}
            </p>
          )}
          {webrtc.report?.addresses.length ? (
            <div className="stack tight">
              <span className="hint">{t('webrtcAddresses')}</span>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                {webrtc.report.addresses.map((a) => (
                  <span key={a.address} className={`chip ${a.kind === 'public' && identity && a.address !== identity.ip ? 'bad' : ''}`}>
                    <span className="mono">{a.address}</span> {a.kind}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          <div className="row">
            {protectedNow ? (
              <>
                <span className="chip ok">{t('webrtcProtected')}</span>
                {policy.ours ? <button type="button" className="btn small" onClick={() => void undo().then(webrtc.rerun)}>{t('webrtcUndo')}</button> : null}
              </>
            ) : policy.controllable ? (
              <button type="button" className="btn primary" onClick={() => void protect().then(webrtc.rerun)}>{t('webrtcProtect')}</button>
            ) : (
              <span className="hint">{t('webrtcControlledElsewhere')}</span>
            )}
          </div>
          <p className="hint">
            {t('webrtcProtectHint')} <a href={siteUrl('webrtcTest', 'report_webrtc')} target="_blank" rel="noreferrer">{t('learnMore')}</a>
          </p>
        </section>

        <section className="card stack">
          <h2>{t('tzTitle')}</h2>
          <TzPanel identity={identity} spoof={session.spoof} />
        </section>

        <section className="card stack">
          <h2>{t('fpTitle')}</h2>
          <FingerprintPanel identity={identity} />
        </section>

        <section className="card stack">
          <h2>{t('dnsTitle')}</h2>
          <p>{dnsNote(local.mode, local.profiles)}</p>
        </section>

        <p className="hint">
          <a href={siteUrl('ipLookup', 'report_tools')} target="_blank" rel="noreferrer">IP lookup</a>
          {' · '}
          <a href={siteUrl('ipv6', 'report_tools')} target="_blank" rel="noreferrer">IPv6 checker</a>
          {' · '}
          <a href={siteUrl('tools', 'report_tools')} target="_blank" rel="noreferrer">LudaxProxy free tools</a>
        </p>
      </div>
    </>
  );
}
