import { useEffect, useMemo, useState } from 'react';
import { loadGeo, type Geo, type Pool } from '../lib/geo';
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
