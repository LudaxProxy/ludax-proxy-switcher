import { useEffect, useMemo, useState } from 'react';
import { asnsOf, loadAsns, loadGeo, type AsnList, type Geo, type Pool } from '../lib/geo';
import { countryName } from './diagnostics';
import { WORLD, type ComboOption } from './combo';
import { t } from '../i18n/t';

export function useGeo(pool: Pool): Geo | null {
  const [geo, setGeo] = useState<Geo | null>(null);
  useEffect(() => {
    let alive = true;
    setGeo(null);
    void loadGeo(pool).then((g) => alive && setGeo(g));
    return () => {
      alive = false;
    };
  }, [pool]);
  return geo;
}

/** The pool's countries as picker options (value = lower-case code, as the login uses). */
export function useCountryOptions(geo: Geo | null, anyLabel: string): ComboOption[] {
  return useMemo(() => {
    const list = Object.entries(geo ?? {})
      .map(([cc, v]) => ({ value: cc.toLowerCase(), label: countryName(cc, v.n), flag: cc, hint: cc }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [{ value: '', label: anyLabel, flag: WORLD, hint: t('ludaxAnyCountryHint') }, ...list];
  }, [geo, anyLabel]);
}

/** Premium's networks (loaded only for the Premium pool; the list is large). */
export function useAsns(pool: Pool): AsnList | null {
  const [list, setList] = useState<AsnList | null>(null);
  useEffect(() => {
    if (pool !== 'premium') return;
    let alive = true;
    void loadAsns().then((l) => alive && setList(l));
    return () => {
      alive = false;
    };
  }, [pool]);
  return pool === 'premium' ? list : null;
}

/**
 * The country's networks as picker options: the ISP's name, its AS number beside it (search
 * finds either). A saved number the list no longer has stays shown, so nothing changes silently.
 */
export function useAsnOptions(list: AsnList | null, cc: string, current: string | undefined): ComboOption[] {
  return useMemo(() => {
    const items: ComboOption[] = asnsOf(list, cc).map(([asn, name]) => ({ value: String(asn), label: name || `AS${asn}`, hint: `AS${asn}` }));
    if (current && !items.some((o) => o.value === current)) items.push({ value: current, label: `AS${current}`, hint: `AS${current}` });
    return [{ value: '', label: t('ludaxAnyAsn') }, ...items];
  }, [list, cc, current]);
}
