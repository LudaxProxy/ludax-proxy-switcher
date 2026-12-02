import { useState } from 'react';
import { t } from '../../i18n/t';
import type { Scheme } from '../../lib/model';
import { maskedLine, parseProxyList, type ParseResult } from '../../lib/parse';
import { importOmega } from '../../lib/omega-import';
import { exportProfiles, importProfiles, profilesFromList } from '../../lib/transfer';
import { writeLocal, type LocalState } from '../../lib/store';

async function readFile(file: File): Promise<unknown> {
  if (file.size > 5_000_000) throw new Error('too big');
  return JSON.parse(await file.text());
}

export function ImportPage({ local }: { local: LocalState }) {
  const [text, setText] = useState('');
  const [scheme, setScheme] = useState<Scheme>('http');
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [withPasswords, setWithPasswords] = useState(false);

  const addList = async () => {
    if (!preview?.ok.length) return;
    const { profiles, secrets } = profilesFromList(preview.ok, local.profiles.length);
    await writeLocal({ profiles: [...local.profiles, ...profiles], secrets: { ...local.secrets, ...secrets } });
    setMessage(t('impAdded', profiles.length));
    setText('');
    setPreview(null);
  };

  const onOmega = async (file: File | undefined) => {
    if (!file) return;
    setSkipped([]);
    try {
      const r = importOmega(await readFile(file));
      if (!r.profiles.length) throw new Error('empty');
      await writeLocal({ profiles: [...local.profiles, ...r.profiles], secrets: { ...local.secrets, ...r.secrets } });
      setMessage(t('impOmegaDone', r.profiles.length));
      setSkipped(r.skipped);
    } catch {
      setMessage(t('impBadFile'));
    }
  };

  const onOwn = async (file: File | undefined) => {
    if (!file) return;
    setSkipped([]);
    try {
      const r = importProfiles(await readFile(file));
      if (!r) throw new Error('format');
      await writeLocal({ profiles: [...local.profiles, ...r.profiles], secrets: { ...local.secrets, ...r.secrets } });
      setMessage(t('impAdded', r.profiles.length));
    } catch {
      setMessage(t('impBadFile'));
    }
  };

  const doExport = () => {
    const file = exportProfiles(local.profiles, local.secrets, withPasswords);
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ludax-proxy-switcher-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  return (
    <>
      <header className="page-head">
        <h1>{t('navImport')}</h1>
      </header>
      <div className="stack" style={{ gap: 16 }}>
        {message ? <div className="alert info" role="status">{message}</div> : null}
        {skipped.length ? (
          <details className="card">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('impSkipped')} ({skipped.length})</summary>
            <ul className="soft">{skipped.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </details>
        ) : null}

        <section className="card form">
          <h2>{t('impPaste')}</h2>
          <p className="hint">{t('impPasteHint')}</p>
          <textarea rows={7} value={text} spellCheck={false} placeholder={'1.2.3.4:8080\nproxy.example.com:3128:user:pass\nsocks5://10.0.0.2:1080'} onChange={(e) => { setText(e.target.value); setPreview(null); }} />
          <div className="row">
            <label className="field" style={{ width: 220 }}>
              {t('impDefaultScheme')}
              <select value={scheme} onChange={(e) => { setScheme(e.target.value as Scheme); setPreview(null); }}>
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="socks5">SOCKS5</option>
                <option value="socks4">SOCKS4</option>
              </select>
            </label>
          </div>
          <div className="row">
            <button type="button" className="btn" disabled={!text.trim()} onClick={() => setPreview(parseProxyList(text, scheme))}>{t('impPreview')}</button>
            <button type="button" className="btn primary" disabled={!preview?.ok.length} onClick={() => void addList()}>{t('impAdd')}</button>
          </div>
          {preview ? (
            <div className="stack tight">
              <span className="chip ok">{t('impFound', preview.ok.length)}</span>
              {preview.bad.length ? <span className="err">{t('impBad', preview.bad.length)}: {preview.bad.slice(0, 5).map((b) => `#${b.line}`).join(', ')}</span> : null}
              <pre className="code" style={{ maxHeight: 180 }}>{preview.ok.slice(0, 50).map(maskedLine).join('\n')}</pre>
            </div>
          ) : null}
        </section>

        <section className="card form">
          <h2>{t('impOmega')}</h2>
          <p className="hint">{t('impOmegaHint')}</p>
          <input type="file" accept=".bak,.json,application/json" onChange={(e) => void onOmega(e.target.files?.[0])} />
        </section>

        <section className="card form">
          <h2>{t('impExport')}</h2>
          <label className="check">
            <input type="checkbox" checked={withPasswords} onChange={(e) => setWithPasswords(e.target.checked)} />
            <span>{t('impExportPasswords')}</span>
          </label>
          <div className="row">
            <button type="button" className="btn" disabled={!local.profiles.length} onClick={doExport}>{t('impExport')}</button>
          </div>
          <h3>{t('impImportJson')}</h3>
          <input type="file" accept=".json,application/json" onChange={(e) => void onOwn(e.target.files?.[0])} />
        </section>
      </div>
    </>
  );
}
