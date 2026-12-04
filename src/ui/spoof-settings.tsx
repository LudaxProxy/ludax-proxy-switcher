/** Settings: the time zone and language websites see (auto = the proxy's country). */
import { useMemo } from 'react';
import { t } from '../i18n/t';
import type { Settings } from '../lib/model';
import type { SessionState } from '../lib/store';
import { allLocales, allZones } from '../lib/spoof';
import { zoneCountries } from '../lib/tz-check';
import { Combo, Segmented, type ComboOption } from './combo';

type Mode = Settings['tzMode'];

function zoneOffset(zone: string): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date());
    return part.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

function localeLabel(loc: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(loc) ?? loc;
  } catch {
    return loc;
  }
}

export function SpoofSettings({ settings, session, set }: { settings: Settings; session: SessionState; set: (p: Partial<Settings>) => void }) {
  const zones: ComboOption[] = useMemo(
    () => allZones().map((z) => ({ value: z, label: z.replace(/_/g, ' '), flag: zoneCountries(z)[0] ?? '', hint: zoneOffset(z) })),
    [],
  );
  const locales: ComboOption[] = useMemo(
    () =>
      allLocales()
        .map((l) => ({ value: l, label: localeLabel(l), flag: l.split('-')[1] ?? '', hint: l }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [],
  );
  const modes = (auto: string): { value: Mode; label: string; sub?: string }[] => [
    { value: 'auto', label: t('spoofAuto'), sub: auto },
    { value: 'manual', label: t('spoofManual'), sub: t('spoofManualSub') },
    { value: 'off', label: t('spoofOff'), sub: t('spoofOffSub') },
  ];
  const now = session.spoof;
  return (
    <section className="card form" style={{ maxWidth: 640 }}>
      <div>
        <h2>{t('spoofTitle')}</h2>
        <p className="hint">{t('spoofIntro')}</p>
      </div>
      <div className="field">
        <span>{t('spoofTz')}</span>
        <Segmented label={t('spoofTz')} value={settings.tzMode} onChange={(tzMode) => set({ tzMode })} options={modes(t('spoofAutoTzSub'))} />
        {settings.tzMode === 'manual' ? (
          <Combo label={t('spoofTz')} options={zones} value={settings.tzManual} onChange={(tzManual) => set({ tzManual })} placeholder={t('spoofPickZone')} searchPlaceholder={t('spoofSearchZone')} emptyText={t('ludaxNoMatch')} />
        ) : null}
      </div>
      <div className="field">
        <span>{t('spoofLang')}</span>
        <Segmented label={t('spoofLang')} value={settings.langMode} onChange={(langMode) => set({ langMode })} options={modes(t('spoofAutoLangSub'))} />
        {settings.langMode === 'manual' ? (
          <Combo label={t('spoofLang')} options={locales} value={settings.langManual} onChange={(langManual) => set({ langManual })} placeholder={t('spoofPickLang')} searchPlaceholder={t('spoofSearchLang')} emptyText={t('ludaxNoMatch')} />
        ) : null}
      </div>
      <div className="spoof-now">
        <span className="hint">{t('spoofNow')}</span>
        <span className={`chip ${now.tz ? 'accent' : ''}`}>{now.tz ? `${now.tz} · ${zoneOffset(now.tz)}` : t('spoofReal')}</span>
        <span className={`chip ${now.lang ? 'accent' : ''}`}>{now.lang ? `${localeLabel(now.lang)} · ${now.lang}` : t('spoofReal')}</span>
      </div>
      <p className="hint">{t('spoofHint')}</p>
    </section>
  );
}
