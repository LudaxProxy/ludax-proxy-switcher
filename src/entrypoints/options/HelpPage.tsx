import { t } from '../../i18n/t';
import { ISSUES_URL, PRIVACY_URL, REPO, siteUrl } from '../../lib/links';
import logo from '../../assets/logo-256.png';

const FAQ: [string, string][] = [
  [
    'Does the extension need a LudaxProxy account?',
    'No. It works with any HTTP, HTTPS, SOCKS4 or SOCKS5 proxy. LudaxProxy customers can paste their dashboard login into the LudaxProxy profile, but nothing is linked to your account.',
  ],
  [
    'What happens when my proxy stops working?',
    'Requests are blocked, not sent without the proxy. The badge turns red and the popup offers “Switch to Direct” or “Retry”. You decide.',
  ],
  [
    'What does the extension send, and where?',
    'Only the identity check: a request to api.ludaxproxy.com/whoami (and Cloudflare, then ipify, if that fails) through your current connection, and a WebRTC request to Cloudflare’s STUN server. No analytics, no tracking. Your proxy logins are only given to the matching proxy server.',
  ],
  [
    'Why do I see “Time zone mismatch”?',
    'Your computer’s time zone is not one of the IP country’s time zones. Some websites compare the two. Change your system time zone to match, or ignore it if it does not matter to you.',
  ],
  [
    'Do I need to restart Chrome after changing the LudaxProxy country?',
    'No. When you change the country, state, city or session of a LudaxProxy profile, the extension refreshes the login Chrome remembers for the gateway, so the next connection uses the new one. If the IP ever does not match, the extension tells you.',
  ],
  [
    'How do I move from SwitchyOmega?',
    'In SwitchyOmega, open Options → Import/Export → Generate backup file. Then open Import & export here and choose that file.',
  ],
];

export function HelpPage() {
  return (
    <>
      <header className="page-head">
        <h1>{t('navHelp')}</h1>
      </header>
      <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
        <section className="card stack">
          <h2>{t('helpLimits')}</h2>
          <ul className="soft" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
            <li>{t('helpLimitSocks')}</li>
            <li>{t('helpLimitCache')}</li>
            <li>{t('helpLimitWorkers')}</li>
            <li>{t('helpLimitTls')}</li>
            <li>{t('helpLimitFp')}</li>
            <li>{t('helpLimitDns')}</li>
          </ul>
        </section>
        <section className="card">
          <h2>{t('helpFaq')}</h2>
          {FAQ.map(([q, a]) => (
            <details key={q} className="faq">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <a className="btn" href={ISSUES_URL} target="_blank" rel="noreferrer">{t('helpReport')}</a>
          <a className="btn" href={`${REPO}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">{t('helpChangelog')}</a>
          <a className="btn" href={PRIVACY_URL} target="_blank" rel="noreferrer">{t('helpPrivacy')}</a>
          <a className="btn" href={REPO} target="_blank" rel="noreferrer">{t('helpSource')}</a>
        </div>
      </div>
    </>
  );
}

export function AboutPage() {
  return (
    <>
      <header className="page-head">
        <h1>{t('navAbout')}</h1>
      </header>
      <div className="card stack" style={{ maxWidth: 640 }}>
        <div className="row">
          <img src={logo} alt="" width={48} height={48} />
          <div>
            <h2>{t('extName')}</h2>
            <p className="muted">{t('aboutVersion', chrome.runtime.getManifest().version)}</p>
          </div>
        </div>
        <p className="soft">{t('aboutLicense')}</p>
        <p>
          {t('madeBy')} <a href={siteUrl('home', 'about')} target="_blank" rel="noreferrer">LudaxProxy</a> · ludaxproxy.com
        </p>
        <div className="row">
          <a className="btn" href={REPO} target="_blank" rel="noreferrer">{t('helpSource')}</a>
          <a className="btn" href={PRIVACY_URL} target="_blank" rel="noreferrer">{t('helpPrivacy')}</a>
        </div>
      </div>
    </>
  );
}
