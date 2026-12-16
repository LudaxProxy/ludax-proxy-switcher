import { t } from '../../i18n/t';
import { clearSync, type LocalState, type SessionState } from '../../lib/store';
import { SpoofSettings } from '../../ui/spoof-settings';
import type { Settings } from '../../lib/model';
import { saveSettings } from '../../ui/hooks';

export function SettingsPage({ local, session }: { local: LocalState; session: SessionState }) {
  const s = local.settings;
  const set = (patch: Partial<Settings>) => void saveSettings(patch);
  return (
    <>
      <header className="page-head">
        <h1>{t('navSettings')}</h1>
      </header>
      <div className="stack" style={{ gap: 16 }}>
      <SpoofSettings settings={s} session={session} set={set} />
      <div className="card form" style={{ maxWidth: 640 }}>
        <label className="field">
          {t('setTheme')}
          <select value={s.theme} onChange={(e) => set({ theme: e.target.value as Settings['theme'] })}>
            <option value="system">{t('setThemeSystem')}</option>
            <option value="dark">{t('setThemeDark')}</option>
            <option value="light">{t('setThemeLight')}</option>
          </select>
        </label>
        <label className="field">
          {t('setIncognito')}
          <select value={s.incognito} onChange={(e) => set({ incognito: e.target.value as Settings['incognito'] })}>
            <option value="same">{t('setIncognitoSame')}</option>
            <option value="direct">{t('setIncognitoDirect')}</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.webrtcAuto} onChange={(e) => set({ webrtcAuto: e.target.checked })} />
          <span>
            {t('setWebrtcAuto')}
            <span className="hint">{t('setWebrtcAutoHint')}</span>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.geoBlock} onChange={(e) => set({ geoBlock: e.target.checked })} />
          <span>
            {t('setGeoBlock')}
            <span className="hint">{t('setGeoBlockHint')}</span>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.notifications} onChange={(e) => set({ notifications: e.target.checked })} />
          <span>{t('setNotifications')}</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={s.syncProfiles}
            onChange={(e) => {
              set({ syncProfiles: e.target.checked });
              if (!e.target.checked) void clearSync();
            }}
          />
          <span>{t('setSync')}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.hideOffers} onChange={(e) => set({ hideOffers: e.target.checked })} />
          <span>{t('setHideOffers')}</span>
        </label>
        <div className="field">
          <span>{t('setShortcuts')}</span>
          <span className="hint">Alt+Shift+P · Alt+Shift+N — {t('setShortcutsHint')}</span>
        </div>
        <div className="field">
          <span>{t('setLanguage')}</span>
          <span className="hint">{t('setLanguageHint')}</span>
        </div>
      </div>
      </div>
    </>
  );
}
