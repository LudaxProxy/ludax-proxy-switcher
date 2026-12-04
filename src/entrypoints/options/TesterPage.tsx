import { useRef, useState } from 'react';
import { t } from '../../i18n/t';
import { FORMAT_PLACEHOLDER, FormatPreview } from '../../ui/formats';
import { DEFAULT_BYPASS } from '../../lib/pac';
import { parseProxyList, maskedLine } from '../../lib/parse';
import type { LocalState } from '../../lib/store';
import { isError, type CheckError, type Identity } from '../../lib/whoami';
import type { ServerProfile } from '../../lib/model';
import { send } from '../../ui/hooks';
import { countryName, errorText, typeLabel } from '../../ui/diagnostics';
import { OfferCard } from '../../ui/offer';

const MAX = 25;
type Result = Identity | CheckError;
type Row = { key: string; label: string; input: Parameters<typeof runOne>[0]; result?: Result; running?: boolean };

function runOne(input: { profileId: string } | { server: ServerProfile; credential?: { username: string; password: string } }) {
  return send<Result>({ type: 'test', input });
}

export function TesterPage({ local }: { local: LocalState }) {
  const servers = local.profiles.filter((p): p is ServerProfile => p.kind === 'server');
  const [rows, setRows] = useState<Row[]>(() =>
    servers.map((p) => ({ key: p.id, label: p.name, input: { profileId: p.id } })),
  );
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const holdNote = local.mode === 'system' || local.profiles.find((p) => p.id === local.mode)?.kind === 'pac';
  const failures = rows.filter((r) => r.result && isError(r.result)).length;

  const run = async (targets: Row[]) => {
    setRunning(true);
    stop.current = false;
    for (const row of targets) {
      if (stop.current) break;
      setRows((rs) => rs.map((r) => (r.key === row.key ? { ...r, running: true, result: undefined } : r)));
      const result = await runOne(row.input);
      setRows((rs) => rs.map((r) => (r.key === row.key ? { ...r, running: false, result } : r)));
      await new Promise((r) => setTimeout(r, 300)); // gentle pace for the public check service
    }
    setRunning(false);
  };

  const addPasted = () => {
    const { ok } = parseProxyList(text);
    const pasted: Row[] = ok.slice(0, MAX).map((p, i) => ({
      key: `paste-${Date.now()}-${i}`,
      label: maskedLine(p),
      input: {
        server: { id: 'tmp', kind: 'server', name: 'test', color: '#8b5cf6', scheme: p.scheme, host: p.host, port: p.port, bypass: [...DEFAULT_BYPASS] },
        credential: p.username ? { username: p.username, password: p.password } : undefined,
      },
    }));
    setRows([...rows.filter((r) => !r.key.startsWith('paste-')), ...pasted]);
    setText('');
  };

  return (
    <>
      <header className="page-head">
        <h1>{t('testTitle')}</h1>
        <p>{t('testIntro')}</p>
      </header>
      <div className="stack" style={{ gap: 16 }}>
        {holdNote ? <div className="alert warn">{t('testHoldNote')}</div> : null}
        <div className="row">
          <button type="button" className="btn primary" disabled={running || !rows.length} onClick={() => void run(rows.slice(0, MAX))}>{t('testRunAll')}</button>
          {running ? <button type="button" className="btn" onClick={() => (stop.current = true)}>{t('testStop')}</button> : null}
        </div>
        <table className="table">
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="mono" style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{r.label}</td>
                <td style={{ width: 120 }}>
                  {r.running ? (
                    <span className="row"><span className="spinner" aria-hidden />{t('testRunning')}</span>
                  ) : r.result ? (
                    isError(r.result) ? <span className="chip bad">{t('testFail')}</span> : <span className="chip ok">{t('testPass')}</span>
                  ) : null}
                </td>
                <td>
                  {r.result && !isError(r.result) ? (
                    <span>
                      <span className="mono">{r.result.ip}</span> · {countryName(r.result.countryCode, r.result.country)} · {typeLabel(r.result.type)} · {r.result.rttMs} ms
                      {r.result.asOrg ? <span className="muted"> · {r.result.asOrg}</span> : null}
                    </span>
                  ) : r.result && isError(r.result) ? (
                    <span className="soft">{errorText(r.result.error, r.result.detail)}</span>
                  ) : null}
                </td>
                <td style={{ width: 70 }}>
                  <button type="button" className="btn small" disabled={running} onClick={() => void run([r])}>{t('testRun')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <section className="card form">
          <label className="field">
            {t('testPasteHint')}
            <textarea rows={4} spellCheck={false} value={text} placeholder={FORMAT_PLACEHOLDER} onChange={(e) => setText(e.target.value)} />
          </label>
          <FormatPreview />
          <div><button type="button" className="btn" disabled={!text.trim()} onClick={addPasted}>{t('impPreview')}</button></div>
        </section>
        <OfferCard local={local} identity={null} webrtc={null} testerFailures={failures} />
      </div>
    </>
  );
}
