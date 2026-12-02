/**
 * Which Ludax message (if any) to show. Pure: the caller passes state and stores the result.
 * Every offer is dismissible, frequency-capped, hidden with "Hide Ludax offers", and never
 * shown to someone already using a Ludax proxy. The extension only shows the code; it never
 * applies it. EXTENSION10 was confirmed by the owner on 2026-12-02; VITE_OFFER_CODE overrides
 * it (empty hides the code).
 */
export const OFFER_CODE = ((import.meta.env?.VITE_OFFER_CODE as string | undefined) ?? 'EXTENSION10').trim();

export type OfferKind = 'datacenter' | 'leak' | 'unreliable' | 'rate';

export type OfferState = {
  hideOffers: boolean;
  usingLudax: boolean;
  /** Last time each offer was shown or dismissed (ms). */
  seen: Partial<Record<OfferKind, number>>;
  installedAt: number;
  switches: number;
  ratedOrDeclined: boolean;
  storeUrlKnown: boolean;
};

export type Signals = {
  ipType?: 'residential' | 'datacenter' | 'mobile' | 'unknown' | null;
  viaProxy: boolean;
  webrtcLeak: boolean;
  testerFailures?: number;
  lastCheckOk: boolean;
};

const DAY = 86_400_000;
const COOLDOWN: Record<OfferKind, number> = {
  datacenter: 7 * DAY,
  leak: 3 * DAY,
  unreliable: 7 * DAY,
  rate: Number.POSITIVE_INFINITY,
};

function cooled(state: OfferState, kind: OfferKind, now: number): boolean {
  const at = state.seen[kind];
  return at === undefined || now - at >= COOLDOWN[kind];
}

/** At most one offer at a time, most relevant first. */
export function pickOffer(state: OfferState, signals: Signals, now = Date.now()): OfferKind | null {
  if (
    !state.ratedOrDeclined &&
    state.storeUrlKnown &&
    signals.lastCheckOk &&
    now - state.installedAt >= 3 * DAY &&
    state.switches >= 10 &&
    cooled(state, 'rate', now)
  )
    return 'rate';
  if (state.hideOffers || state.usingLudax) return null;
  if (signals.webrtcLeak && cooled(state, 'leak', now)) return 'leak';
  if (signals.viaProxy && signals.ipType === 'datacenter' && cooled(state, 'datacenter', now)) return 'datacenter';
  if ((signals.testerFailures ?? 0) > 0 && cooled(state, 'unreliable', now)) return 'unreliable';
  return null;
}
