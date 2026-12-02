import { createRoot } from 'react-dom/client';
import '../../ui/styles.css';
import { t } from '../../i18n/t';
import logo from '../../assets/logo-256.png';
import { PRIVACY_URL } from '../../lib/links';
import { useExtState, useTheme } from '../../ui/hooks';

const css = `
.wel { max-width: 860px; margin: 0 auto; padding: 56px 28px 80px; display: grid; gap: 32px; }
.wel-hero { display: grid; gap: 14px; justify-items: start; }
.wel-hero img { width: 64px; height: 64px; }
.wel-hero h1 { font-size: 34px; }
.wel-hero p { font-size: 16px; color: var(--text-soft); }
.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.step { display: grid; gap: 8px; align-content: start; }
.step .n { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); font-weight: 700; }
@media (max-width: 760px) { .steps { grid-template-columns: 1fr; } }
`;

function Welcome() {
  const state = useExtState();
  useTheme(state?.local.settings);
  const restored = Number(new URLSearchParams(location.search).get('restored') ?? 0);
  const open = (hash: string) => (location.href = chrome.runtime.getURL(`/options.html#${hash}`));
  return (
    <main className="wel">
      <style>{css}</style>
      <section className="wel-hero">
        <img src={logo} alt="" />
        <h1>
          <span className="grad-text">{t('welTitle')}</span>
        </h1>
        <p>{t('welSub')}</p>
        {restored ? <div className="alert info">{t('impAdded', restored)}</div> : null}
      </section>
      <section className="steps">
        <div className="card step">
          <span className="n">1</span>
          <h3>{t('welStep1')}</h3>
          <p className="soft">{t('welStep1Text')}</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn primary small" onClick={() => open('new')}>{t('popupAddFirst')}</button>
            <button type="button" className="btn small" onClick={() => open('import')}>{t('navImport')}</button>
          </div>
        </div>
        <div className="card step">
          <span className="n">2</span>
          <h3>{t('welStep2')}</h3>
          <p className="soft">{t('welStep2Text')}</p>
          <div><button type="button" className="btn small" onClick={() => open('report')}>{t('welCheckNow')}</button></div>
        </div>
        <div className="card step">
          <span className="n">3</span>
          <h3>{t('welStep3')}</h3>
          <p className="soft">{t('welStep3Text')}</p>
        </div>
      </section>
      <p className="hint">
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer">{t('welPrivacy')}</a>
      </p>
    </main>
  );
}

document.documentElement.lang = chrome.i18n.getUILanguage();
createRoot(document.getElementById('root')!).render(<Welcome />);
