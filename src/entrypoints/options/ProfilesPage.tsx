import { useEffect, useMemo, useState } from 'react';
import { t } from '../../i18n/t';
import {
  newId,
  PALETTE,
  PacProfile,
  serverKey,
  ServerProfile,
  supportsAuth,
  SwitchProfile,
  type Credential,
  type Profile,
  type Rule,
  type Scheme,
} from '../../lib/model';
import { DEFAULT_BYPASS, ruleError } from '../../lib/pac';
import { writeLocal, type LocalState } from '../../lib/store';
import {
  cleanBasePassword,
  cleanBaseUser,
  LUDAX_GATEWAY,
  ludaxLogin,
  ludaxProblem,
  newSession,
  snippets,
} from '../../lib/ludax-format';
import { siteUrl } from '../../lib/links';
import { send } from '../../ui/hooks';
import { countryName, CopyButton } from '../../ui/diagnostics';
import zoneData from '../../data/tz-countries.json';

type Kind = 'server' | 'ludax' | 'pac' | 'switch';

function blank(kind: Kind, count: number): Profile {
  const color = PALETTE[count % PALETTE.length]!;
  if (kind === 'pac') return { id: newId(), kind: 'pac', name: t('kindPac'), color, url: 'https://' };
  if (kind === 'switch') return { id: newId(), kind: 'switch', name: t('kindSwitch'), color, rules: [], fallback: 'direct' };
  if (kind === 'ludax')
    return {
      id: newId(),
      kind: 'server',
      name: 'Ludax residential',
      color: '#8b5cf6',
      scheme: 'http',
      host: LUDAX_GATEWAY.host,
      port: LUDAX_GATEWAY.ports.residential,
      bypass: [...DEFAULT_BYPASS],
      ludax: { product: 'residential', country: '', state: '', city: '', sticky: true, minutes: 30, session: newSession() },
    };
  return { id: newId(), kind: 'server', name: t('profNew'), color, scheme: 'http', host: '', port: 8080, bypass: [...DEFAULT_BYPASS] };
}

export function ProfilesPage({ local, selected }: { local: LocalState; selected: string }) {
  const [draftNew, setDraftNew] = useState<Profile | null>(null);
  const current = draftNew ?? local.profiles.find((p) => p.id === selected) ?? null;

  useEffect(() => {
    if (selected === 'new' && !draftNew) setDraftNew(blank('server', local.profiles.length));
    if (selected && selected !== 'new' && draftNew && draftNew.id !== selected) setDraftNew(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const create = (kind: Kind) => {
    setDraftNew(blank(kind, local.profiles.length));
    history.replaceState(null, '', '#profiles/new');
  };

  return (
    <>
      <header className="page-head">
        <h1>{t('navProfiles')}</h1>
      </header>
      <div className="split">
        <div className="stack">
          <div className="plist-opt">
            {local.profiles.map((p) => (
              <a key={p.id} href={`#profiles/${p.id}`} aria-current={current?.id === p.id} onClick={() => setDraftNew(null)}>
                <span className="dot" style={{ background: p.color }} />
                <span className="grow truncate">
                  {p.name}
                  <small className="truncate">
                    {p.kind === 'server' ? `${p.scheme.toUpperCase()} ${p.host}:${p.port}` : p.kind === 'pac' ? t('kindPac') : t('kindSwitch')}
                  </small>
                </span>
                {local.mode === p.id ? <span className="chip accent">{t('profInUse')}</span> : null}
              </a>
            ))}
          </div>
          <div className="stack tight">
            <button type="button" className="btn primary" onClick={() => create('server')}>+ {t('profNew')}</button>
            <button type="button" className="btn" onClick={() => create('ludax')}>+ {t('profNewLudax')}</button>
            <div className="grid2">
              <button type="button" className="btn" onClick={() => create('switch')}>+ {t('profNewSwitch')}</button>
              <button type="button" className="btn" onClick={() => create('pac')}>+ {t('profNewPac')}</button>
            </div>
          </div>
        </div>
        <div>
          {current ? (
            <Editor
              key={current.id}
              profile={current}
              isNew={!!draftNew}
              local={local}
              onSaved={(id) => {
                setDraftNew(null);
                location.hash = `#profiles/${id}`;
              }}
              onDeleted={() => {
                setDraftNew(null);
                location.hash = '#profiles';
              }}
            />
          ) : (
            <div className="card muted">{t('profEmpty')}</div>
          )}
        </div>
      </div>
    </>
  );
}

function Editor({
  profile,
  isNew,
  local,
  onSaved,
  onDeleted,
}: {
  profile: Profile;
  isNew: boolean;
  local: LocalState;
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<Profile>(profile);
  const [secret, setSecret] = useState<Credential>(local.secrets[profile.id] ?? { username: '', password: '' });
  const [saved, setSaved] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const active = local.mode === profile.id;

  const patch = (p: Partial<Profile>) => {
    setDraft((d) => ({ ...d, ...p }) as Profile);
    setSaved(false);
  };

  const ludax = draft.kind === 'server' ? draft.ludax : undefined;
  const ludaxLoginNow = ludax
    ? ludaxLogin({ ...ludax, baseUser: secret.baseUser ?? '', basePassword: secret.basePassword ?? '' })
    : null;
  const ludaxErr = ludax ? ludaxProblem({ ...ludax, baseUser: secret.baseUser ?? '', basePassword: secret.basePassword ?? '' }) : null;

  const validation = useMemo(() => {
    if (draft.kind === 'server') return ServerProfile.safeParse(draft);
    if (draft.kind === 'pac') return PacProfile.safeParse(draft);
    // Empty rows are dropped on save rather than blocking it.
    return SwitchProfile.safeParse({ ...draft, rules: draft.rules.filter((r) => r.pattern.trim()) });
  }, [draft]);
  const issues = new Set(validation.success ? [] : validation.error.issues.map((i) => String(i.path[0])));
  const pacUrlBad = draft.kind === 'pac' && !/^https?:\/\//i.test(draft.url);

  const save = async () => {
    setShowErrors(true);
    if (!validation.success || pacUrlBad || ludaxErr) return;
    const value = validation.data as Profile;
    const profiles = isNew ? [...local.profiles, value] : local.profiles.map((p) => (p.id === value.id ? value : p));
    const secrets = { ...local.secrets };
    if (value.kind === 'server' && value.ludax && ludaxLoginNow) {
      // Keep what the user pasted (e.g. "resi-lx_…") so the field shows it unchanged; the
      // login is built from the cleaned value.
      secrets[value.id] = {
        ...ludaxLoginNow,
        baseUser: (secret.baseUser ?? '').trim(),
        basePassword: (secret.basePassword ?? '').trim(),
      };
    } else if (value.kind === 'server' && supportsAuth(value.scheme) && secret.username) {
      secrets[value.id] = { username: secret.username, password: secret.password };
    } else delete secrets[value.id];
    await writeLocal({ profiles, secrets });
    setSaved(true);
    onSaved(value.id);
  };

  const remove = async () => {
    if (!confirm(t('profDeleteConfirm', draft.name))) return;
    const secrets = { ...local.secrets };
    delete secrets[profile.id];
    await writeLocal({ profiles: local.profiles.filter((p) => p.id !== profile.id), secrets });
    onDeleted();
  };

  const duplicate = async () => {
    const copy = { ...structuredClone(profile), id: newId(), name: `${profile.name} 2`.slice(0, 60) } as Profile;
    const secrets = { ...local.secrets };
    if (local.secrets[profile.id]) secrets[copy.id] = { ...local.secrets[profile.id]! };
    await writeLocal({ profiles: [...local.profiles, copy], secrets });
    onSaved(copy.id);
  };

  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="row between">
        <h2>{ludax ? t('ludaxTitle') : draft.kind === 'server' ? t('kindServer') : draft.kind === 'pac' ? t('kindPac') : t('kindSwitch')}</h2>
        {!isNew ? (
          <div className="row">
            {!active ? (
              <button type="button" className="btn small" onClick={() => void send({ type: 'setMode', mode: profile.id })}>
                {t('profUse')}
              </button>
            ) : (
              <span className="chip accent">{t('profInUse')}</span>
            )}
            <button type="button" className="btn small" onClick={() => void duplicate()}>{t('profDuplicate')}</button>
            <button type="button" className="btn small danger" disabled={active} title={active ? t('profInUse') : undefined} onClick={() => void remove()}>
              {t('profDelete')}
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid2">
        <label className="field">
          {t('profName')}
          <input type="text" value={draft.name} maxLength={60} aria-invalid={showErrors && issues.has('name')} onChange={(e) => patch({ name: e.target.value })} />
          {showErrors && issues.has('name') ? <span className="err">{t('profErrName')}</span> : null}
        </label>
        <div className="field">
          <span>{t('profColor')}</span>
          <div className="swatches" role="group" aria-label={t('profColor')}>
            {PALETTE.map((c) => (
              <button key={c} type="button" className="swatch" style={{ background: c }} aria-pressed={draft.color === c} aria-label={c} onClick={() => patch({ color: c })} />
            ))}
          </div>
        </div>
      </div>

      {draft.kind === 'server' && ludax ? (
        <LudaxFields draft={draft} secret={secret} setSecret={setSecret} patch={patch} error={showErrors ? ludaxErr : null} login={ludaxLoginNow!} />
      ) : null}
      {draft.kind === 'server' && !ludax ? (
        <ServerFields draft={draft} secret={secret} setSecret={setSecret} patch={patch} issues={showErrors ? issues : new Set()} />
      ) : null}
      {draft.kind === 'server' ? (
        <label className="field">
          {t('profBypass')}
          <textarea
            rows={4}
            value={draft.bypass.join('\n')}
            onChange={(e) => patch({ bypass: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 500) })}
          />
          <span className="hint">{t('profBypassHint')}</span>
        </label>
      ) : null}
      {draft.kind === 'pac' ? (
        <label className="field">
          {t('profPacUrl')}
          <input type="url" value={draft.url} aria-invalid={showErrors && pacUrlBad} onChange={(e) => patch({ url: e.target.value.trim() })} />
          {showErrors && pacUrlBad ? <span className="err">{t('profErrUrl')}</span> : null}
        </label>
      ) : null}
      {draft.kind === 'switch' ? <SwitchFields draft={draft} local={local} patch={patch} /> : null}

      <div className="row">
        <button type="submit" className="btn primary">{t('profSave')}</button>
        {saved ? <span className="chip ok" role="status">{t('profSaved')}</span> : null}
        {showErrors && !validation.success ? (
          <span className="err" role="alert">
            {issues.has('host') ? t('profErrHost') : issues.has('port') ? t('profErrPort') : issues.has('name') ? t('profErrName') : t('error')}
          </span>
        ) : null}
      </div>
    </form>
  );
}

function ServerFields({
  draft,
  secret,
  setSecret,
  patch,
  issues,
}: {
  draft: ServerProfile;
  secret: Credential;
  setSecret: (c: Credential) => void;
  patch: (p: Partial<ServerProfile>) => void;
  issues: Set<string>;
}) {
  const [show, setShow] = useState(false);
  const auth = supportsAuth(draft.scheme);
  return (
    <>
      <div className="grid3">
        <label className="field">
          {t('profHost')}
          <input type="text" value={draft.host} placeholder="proxy.example.com" spellCheck={false} aria-invalid={issues.has('host')} onChange={(e) => patch({ host: e.target.value.trim() })} />
          {issues.has('host') ? <span className="err">{t('profErrHost')}</span> : null}
        </label>
        <label className="field">
          {t('profPort')}
          <input type="number" min={1} max={65535} value={draft.port || ''} aria-invalid={issues.has('port')} onChange={(e) => patch({ port: Number(e.target.value) })} />
          {issues.has('port') ? <span className="err">{t('profErrPort')}</span> : null}
        </label>
        <label className="field">
          {t('profScheme')}
          <select value={draft.scheme} onChange={(e) => patch({ scheme: e.target.value as Scheme })}>
            <option value="http">HTTP</option>
            <option value="https">HTTPS</option>
            <option value="socks5">SOCKS5</option>
            <option value="socks4">SOCKS4</option>
          </select>
        </label>
      </div>
      {draft.scheme === 'https' ? <p className="hint">{t('profHttpsHint')}</p> : null}
      {auth ? (
        <div className="grid2">
          <label className="field">
            {t('profUser')}
            <input type="text" autoComplete="off" spellCheck={false} value={secret.username} onChange={(e) => setSecret({ ...secret, username: e.target.value })} />
          </label>
          <label className="field">
            {t('profPass')}
            <div className="row">
              <input type={show ? 'text' : 'password'} autoComplete="new-password" value={secret.password} onChange={(e) => setSecret({ ...secret, password: e.target.value })} />
              <button type="button" className="btn small" onClick={() => setShow(!show)}>{show ? t('profHidePass') : t('profShowPass')}</button>
            </div>
          </label>
        </div>
      ) : (
        <div className="alert warn">{t('profSocksAuth')}</div>
      )}
    </>
  );
}

const COUNTRIES = [...new Set(Object.values(zoneData.zones as Record<string, string[]>).flat())];

function LudaxFields({
  draft,
  secret,
  setSecret,
  patch,
  error,
  login,
}: {
  draft: ServerProfile;
  secret: Credential;
  setSecret: (c: Credential) => void;
  patch: (p: Partial<ServerProfile>) => void;
  error: string | null;
  login: { username: string; password: string };
}) {
  const ludax = draft.ludax!;
  const [show, setShow] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [tab, setTab] = useState<'curl' | 'python' | 'node'>('curl');
  const setLudax = (p: Partial<typeof ludax>) => patch({ ludax: { ...ludax, ...p } });
  const countries = useMemo(
    () => COUNTRIES.map((cc) => [cc, countryName(cc)] as const).sort((a, b) => a[1].localeCompare(b[1])),
    [],
  );
  const protocol = ludax.protocol ?? 'http';
  const socksPort = LUDAX_GATEWAY.socksPorts[ludax.product];
  const code = snippets(login, { host: draft.host, port: protocol === 'socks5' ? socksPort : draft.port }, reveal, protocol);
  return (
    <>
      <p className="soft">{t('ludaxIntro')}</p>
      <div className="grid2">
        <label className="field">
          {t('ludaxProduct')}
          <select
            value={ludax.product}
            onChange={(e) => {
              const product = e.target.value as 'residential' | 'premium';
              patch({
                ludax: { ...ludax, product },
                port: LUDAX_GATEWAY.ports[product],
                name: draft.name.startsWith('Ludax ') ? `Ludax ${product}` : draft.name,
              });
            }}
          >
            <option value="residential">{t('ludaxResidential')}</option>
            <option value="premium">{t('ludaxPremium')}</option>
          </select>
        </label>
        <label className="field">
          {t('ludaxProtocol')}
          <select value={protocol} onChange={(e) => setLudax({ protocol: e.target.value as 'http' | 'socks5' })}>
            <option value="http">{t('ludaxProtoHttp')}</option>
            <option value="socks5">{t('ludaxProtoSocks')}</option>
          </select>
        </label>
      </div>
      {protocol === 'socks5' ? <p className="hint">{t('ludaxSocksNote', String(socksPort), String(draft.port))}</p> : null}
      <div className="grid2">
        <label className="field">
          {t('profHost')}
          <input type="text" value={draft.host} onChange={(e) => patch({ host: e.target.value.trim() })} />
        </label>
        <label className="field">
          {t('ludaxBrowserPort')}
          <input type="number" value={draft.port} onChange={(e) => patch({ port: Number(e.target.value) })} />
        </label>
      </div>
      <div className="grid2">
        <label className="field">
          {t('profUser')}
          <input
            type="text"
            placeholder="resi-lx_… or lx_…"
            autoComplete="off"
            spellCheck={false}
            value={secret.baseUser ?? ''}
            onChange={(e) => {
              const value = e.target.value;
              setSecret({ ...secret, baseUser: value });
              // A pasted prefix tells the product: premium-/premi- or resi-.
              const product = /^\s*premi(um)?-/i.test(value) ? 'premium' : /^\s*resi-/i.test(value) ? 'residential' : null;
              if (product && product !== ludax.product)
                patch({ ludax: { ...ludax, product }, port: LUDAX_GATEWAY.ports[product] });
            }}
          />
        </label>
        <label className="field">
          {t('profPass')}
          <div className="row">
            <input type={show ? 'text' : 'password'} autoComplete="new-password" value={secret.basePassword ?? ''} onChange={(e) => setSecret({ ...secret, basePassword: e.target.value })} />
            <button type="button" className="btn small" onClick={() => setShow(!show)}>{show ? t('profHidePass') : t('profShowPass')}</button>
          </div>
        </label>
      </div>
      {!error && secret.baseUser && secret.basePassword ? (
        <div className="field">
          <span>{t('ludaxPreview')}</span>
          <code className="hint" style={{ overflowWrap: 'anywhere' }}>
            {login.username} : ••••{login.password.slice(cleanBasePassword(secret.basePassword).length)} @ {draft.host}:{draft.port}
          </code>
        </div>
      ) : null}
      {error === 'user' ? <p className="err">{t('ludaxErrUser')}</p> : error === 'password' ? <p className="err">{t('ludaxErrPass')}</p> : error === 'city_needs_state' ? <p className="err">{t('ludaxErrCity')}</p> : null}
      <div className="grid3">
        <label className="field">
          {t('ludaxCountry')}
          <select value={ludax.country} onChange={(e) => setLudax({ country: e.target.value })}>
            <option value="">{t('ludaxAnyCountry')}</option>
            {countries.map(([cc, name]) => (
              <option key={cc} value={cc.toLowerCase()}>{name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          {t('ludaxState')}
          <input type="text" disabled={!ludax.country} value={ludax.state} onChange={(e) => setLudax({ state: e.target.value })} />
        </label>
        <label className="field">
          {t('ludaxCity')}
          <input type="text" disabled={!ludax.country} value={ludax.city} onChange={(e) => setLudax({ city: e.target.value })} />
        </label>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 14 }}>
        <label className="check">
          <input type="checkbox" checked={ludax.sticky} onChange={(e) => setLudax({ sticky: e.target.checked, session: ludax.session || newSession() })} />
          <span>
            {t('ludaxSticky')}
            <span className="hint" style={{ display: 'block' }}>{t('ludaxStickyHint')}</span>
          </span>
        </label>
        {ludax.sticky ? (
          <>
            <label className="field" style={{ width: 110 }}>
              {t('ludaxMinutes')}
              <input type="number" min={1} max={1000} value={ludax.minutes} onChange={(e) => setLudax({ minutes: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })} />
            </label>
            <button type="button" className="btn small" onClick={() => setLudax({ session: newSession() })}>{t('ludaxNewIp')}</button>
          </>
        ) : null}
      </div>
      <p className="hint">{t('ludaxRestartHint')}</p>
      <details className="card" style={{ background: 'var(--surface-2)' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('ludaxCode')}</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <p className="hint">{t('ludaxCodeHint')} <a href={siteUrl('tlsProxy', 'ludax_code')} target="_blank" rel="noreferrer">{t('learnMore')}</a></p>
          <div className="row between">
            <div className="tabs" role="tablist">
              {(['curl', 'python', 'node'] as const).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className="btn small" onClick={() => setTab(k)}>{k}</button>
              ))}
            </div>
            <label className="check hint">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
              {t('ludaxReveal')}
            </label>
          </div>
          <pre className="code">{code[tab]}</pre>
          <div><CopyButton text={code[tab]} /></div>
        </div>
      </details>
      <p className="hint">
        {t('ludaxNoAccount')} <a href={siteUrl('residential', 'ludax_helper')} target="_blank" rel="noreferrer">{t('ludaxSeePlans')}</a>
      </p>
    </>
  );
}

function SwitchFields({ draft, local, patch }: { draft: SwitchProfile; local: LocalState; patch: (p: Partial<SwitchProfile>) => void }) {
  const servers = local.profiles.filter((p): p is ServerProfile => p.kind === 'server');
  const ids = new Set(servers.map((s) => s.id));
  const setRule = (i: number, r: Partial<Rule>) => patch({ rules: draft.rules.map((x, j) => (j === i ? { ...x, ...r } : x)) });
  const move = (i: number, d: -1 | 1) => {
    const rules = [...draft.rules];
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    [rules[i], rules[j]] = [rules[j]!, rules[i]!];
    patch({ rules });
  };
  // Two targets on the same server with different logins: Chrome keeps only one login per server.
  const shared = useMemo(() => {
    const used = new Set([...draft.rules.filter((r) => r.enabled).map((r) => r.target), draft.fallback]);
    const byKey = new Map<string, Set<string>>();
    for (const s of servers.filter((s) => used.has(s.id))) {
      const key = serverKey(s);
      const set = byKey.get(key) ?? new Set();
      set.add(local.secrets[s.id]?.username ?? '');
      byKey.set(key, set);
    }
    return [...byKey].filter(([, users]) => users.size > 1).map(([k]) => k);
  }, [draft, servers, local.secrets]);

  const targetSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <select value={ids.has(value) || value === 'direct' ? value : ''} aria-label={label} aria-invalid={!(ids.has(value) || value === 'direct')} onChange={(e) => onChange(e.target.value)}>
      {!(ids.has(value) || value === 'direct') ? <option value="">—</option> : null}
      <option value="direct">{t('modeDirect')}</option>
      {servers.map((s) => (
        <option key={s.id} value={s.id}>{s.name}</option>
      ))}
    </select>
  );

  return (
    <div className="stack">
      <div>
        <h3>{t('ruleTitle')}</h3>
        <p className="hint">{t('ruleHint')}</p>
      </div>
      <div className="rules">
        {draft.rules.map((r, i) => {
          const bad = ruleError(r);
          const missing = r.target !== 'direct' && !ids.has(r.target);
          return (
            <div key={r.id} className="stack tight">
              <div className="rule">
                <input type="checkbox" checked={r.enabled} aria-label={t('ruleOn')} onChange={(e) => setRule(i, { enabled: e.target.checked })} />
                <input type="text" value={r.pattern} placeholder="*.example.com" spellCheck={false} aria-label={t('rulePattern')} aria-invalid={!!bad} onChange={(e) => setRule(i, { pattern: e.target.value })} />
                <select value={r.type} aria-label={t('ruleType')} onChange={(e) => setRule(i, { type: e.target.value as Rule['type'] })}>
                  <option value="wildcard">{t('ruleWildcard')}</option>
                  <option value="regex">{t('ruleRegex')}</option>
                </select>
                {targetSelect(r.target, (v) => setRule(i, { target: v }), t('ruleTarget'))}
                <div className="moves">
                  <button type="button" className="btn small ghost" aria-label={t('ruleMoveUp')} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="btn small ghost" aria-label={t('ruleMoveDown')} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="btn small ghost danger" aria-label={t('ruleRemove')} onClick={() => patch({ rules: draft.rules.filter((_, j) => j !== i) })}>✕</button>
                </div>
              </div>
              {bad === 'regex' ? <span className="err">{t('ruleBadRegex')}</span> : null}
              {missing ? <span className="err">{t('ruleMissing')}</span> : null}
            </div>
          );
        })}
      </div>
      <div>
        <button
          type="button"
          className="btn small"
          onClick={() => patch({ rules: [...draft.rules, { id: newId('r'), type: 'wildcard', pattern: '', target: servers[0]?.id ?? 'direct', enabled: true }] })}
        >
          + {t('ruleAdd')}
        </button>
      </div>
      <label className="field" style={{ maxWidth: 320 }}>
        {t('ruleFallback')}
        {targetSelect(draft.fallback, (v) => patch({ fallback: v }), t('ruleFallback'))}
        {draft.fallback !== 'direct' && !ids.has(draft.fallback) ? <span className="err">{t('ruleMissing')}</span> : null}
      </label>
      {shared.map((k) => (
        <div key={k} className="alert warn">{t('profSharedServer', k)}</div>
      ))}
    </div>
  );
}
