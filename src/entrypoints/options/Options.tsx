import { useEffect, useState } from 'react';
import { t } from '../../i18n/t';
import { siteUrl } from '../../lib/links';
import type { MessageKey } from '../../i18n/en';
import logo from '../../assets/logo-256.png';
import { useExtState, useTheme } from '../../ui/hooks';
import { ProfilesPage } from './ProfilesPage';
import { ImportPage } from './ImportPage';
import { TesterPage } from './TesterPage';
import { ReportPage } from './ReportPage';
import { SettingsPage } from './SettingsPage';
import { HelpPage, AboutPage } from './HelpPage';

const PAGES: [string, MessageKey][] = [
  ['profiles', 'navProfiles'],
  ['import', 'navImport'],
  ['tester', 'navTester'],
  ['report', 'navReport'],
  ['settings', 'navSettings'],
  ['help', 'navHelp'],
  ['about', 'navAbout'],
];

function useHash(): string {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export function Options() {
  const state = useExtState();
  useTheme(state?.local.settings);
  const hash = useHash();
  const [page, arg] = (() => {
    if (hash === 'new') return ['profiles', 'new'];
    const [p, a] = hash.split('/');
    return [PAGES.some(([id]) => id === p) ? p! : 'profiles', a ?? ''];
  })();

  useEffect(() => {
    const label = PAGES.find(([id]) => id === page)?.[1];
    document.title = `${label ? t(label) : ''} – ${t('extName')}`;
  }, [page]);

  return (
    <div className="shell">
      <nav className="side" aria-label={t('extName')}>
        <div className="brand">
          <img src={logo} alt="" />
          <div>
            <b>{t('extName')}</b>
            <span>v{chrome.runtime.getManifest().version}</span>
          </div>
        </div>
        {PAGES.map(([id, label]) => (
          <a key={id} className="nav" href={`#${id}`} aria-current={page === id ? 'page' : undefined}>
            {t(label)}
          </a>
        ))}
        <div className="spacer" />
        <div className="mini">
          {t('madeBy')}{' '}
          <a href={siteUrl('home', 'options_sidebar')} target="_blank" rel="noreferrer">LudaxProxy</a>
        </div>
      </nav>
      <main className="main">
        {!state ? null : page === 'profiles' ? (
          <ProfilesPage local={state.local} selected={arg} />
        ) : page === 'import' ? (
          <ImportPage local={state.local} />
        ) : page === 'tester' ? (
          <TesterPage local={state.local} />
        ) : page === 'report' ? (
          <ReportPage local={state.local} session={state.session} />
        ) : page === 'settings' ? (
          <SettingsPage local={state.local} session={state.session} />
        ) : page === 'help' ? (
          <HelpPage />
        ) : (
          <AboutPage />
        )}
      </main>
    </div>
  );
}
