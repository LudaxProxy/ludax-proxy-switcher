import { t } from '../i18n/t';
import { countryName } from './diagnostics';

/** Default profile name: "LudaxProxy · Normal pool · United States". */
export function ludaxName(product: 'residential' | 'premium', country: string): string {
  const pool = product === 'premium' ? t('ludaxPremium') : t('ludaxResidential');
  return `LudaxProxy · ${pool} · ${country ? countryName(country.toUpperCase()) : t('ludaxAnyCountry')}`.slice(0, 60);
}
