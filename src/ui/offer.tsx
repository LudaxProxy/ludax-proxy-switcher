import { t } from '../i18n/t';
import { siteUrl, STORE_REVIEWS_URL } from '../lib/links';
import { isLudaxHost } from '../lib/ludax-format';
import { OFFER_CODE, pickOffer, type OfferKind } from '../lib/offers';
import { updateCounters, type LocalState } from '../lib/store';
import type { Identity } from '../lib/whoami';
import type { Verdict } from '../lib/webrtc';
import { CopyButton } from './diagnostics';

export function usingLudax(local: LocalState): boolean {
  return local.profiles.some((p) => p.kind === 'server' && isLudaxHost(p.host));
}

async function mark(kind: OfferKind, final = false) {
  await updateCounters((c) => ({ ...c, seen: { ...c.seen, [kind]: Date.now() }, ratedOrDeclined: c.ratedOrDeclined || final }));
}

export function OfferCard({
  local,
  identity,
  webrtc,
  testerFailures,
}: {
  local: LocalState;
  identity: Identity | null;
  webrtc: Verdict | null;
  testerFailures?: number;
}) {
  const c = local.counters;
  if (!c) return null;
  const kind = pickOffer(
    {
      hideOffers: local.settings.hideOffers,
      usingLudax: usingLudax(local),
      seen: c.seen,
      installedAt: c.installedAt,
      switches: c.switches,
      ratedOrDeclined: c.ratedOrDeclined,
      storeUrlKnown: !!STORE_REVIEWS_URL,
    },
    {
      ipType: identity?.type ?? null,
      viaProxy: local.mode !== 'direct' && local.mode !== 'system',
      webrtcLeak: webrtc === 'leak',
      testerFailures,
      lastCheckOk: !!identity,
    },
  );
  if (!kind) return null;

  if (kind === 'rate')
    return (
      <div className="alert info" role="note">
        <span>{t('offerRate')}</span>
        <div className="row">
          <a className="btn small primary" href={STORE_REVIEWS_URL} target="_blank" rel="noreferrer" onClick={() => void mark('rate', true)}>
            {t('offerRateYes')}
          </a>
          <button type="button" className="btn small ghost" onClick={() => void mark('rate', true)}>
            {t('offerRateNo')}
          </button>
        </div>
      </div>
    );

  const text = kind === 'datacenter' ? t('offerDatacenter') : kind === 'unreliable' ? t('testUnreliable') : t('offerLeak');
  const href =
    kind === 'leak' ? siteUrl('webrtcTest', 'webrtc_leak') : siteUrl('residential', kind === 'datacenter' ? 'datacenter_ip' : 'tester');
  return (
    <div className="alert info" role="note">
      <span>{text}</span>
      {OFFER_CODE && kind !== 'leak' ? (
        <div className="row">
          <span className="hint">{t('offerCode', 10, OFFER_CODE)}</span>
          <CopyButton text={OFFER_CODE} />
        </div>
      ) : null}
      <div className="row">
        <a className="btn small primary" href={href} target="_blank" rel="noreferrer" onClick={() => void mark(kind)}>
          {kind === 'leak' ? t('learnMore') : t('offerSee')}
        </a>
        <button type="button" className="btn small ghost" onClick={() => void mark(kind)}>
          {t('offerDismiss')}
        </button>
      </div>
    </div>
  );
}
