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
  PREMIUM_DEVICES,
  snippets,
  ludaxSocksPort,
} from '../../lib/ludax-format';
import { siteUrl } from '../../lib/links';
import { send } from '../../ui/hooks';
import { countryName, CopyButton } from '../../ui/diagnostics';
import { Combo, Segmented } from '../../ui/combo';
import { ludaxName } from '../../ui/ludax-name';
import { useAsnOptions, useAsns, useCountryOptions, useGeo } from '../../ui/geo-hooks';
import { citiesOf, loadGeo, statesOf } from '../../lib/geo';

type Kind = 'server' | 'ludax' | 'pac' | 'switch';

function blank(kind: Kind, count: number): Profile {
  const color = PALETTE[count % PALETTE.length]!;
  if (kind === 'pac') return { id: newId(), kind: 'pac', name: t('kindPac'), color, url: 'https://' };
  if (kind === 'switch') return { id: newId(), kind: 'switch', name: t('kindSwitch'), color, rules: [], fallback: 'direct' };
  if (kind === 'ludax')
    return {
      id: newId(),
      kind: 'server',
      name: ludaxName('residential', ''),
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
  const pool = ludax.product;
  const geo = useGeo(pool);
  const [show, setShow] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [tab, setTab] = useState<'curl' | 'python' | 'node'>('curl');
  const setLudax = (p: Partial<typeof ludax>) => patch({ ludax: { ...ludax, ...p } });
  const protocol = ludax.protocol ?? 'http';
  const socksPort = LUDAX_GATEWAY.socksPorts[pool];
  const shownPort = protocol === 'socks5' ? socksPort : draft.port;
  const code = snippets(login, { host: draft.host, port: shownPort }, reveal, protocol);

  const countries = useCountryOptions(geo, t('ludaxAnyCountry'));
  const states = useMemo(
    () => [{ value: '', label: t('ludaxAnyState') }, ...statesOf(geo, ludax.country).map(([value, label]) => ({ value, label }))],
    [geo, ludax.country],
  );
  const cities = useMemo(
    () => [{ value: '', label: t('ludaxAnyCity') }, ...citiesOf(geo, ludax.country, ludax.state).map(([value, label]) => ({ value, label }))],
    [geo, ludax.country, ludax.state],
  );
  const asnList = useAsns(pool);
  const asns = useAsnOptions(asnList, ludax.country, ludax.asn);

  /** Switching pool: the port follows, and a location the new pool lacks is cleared. */
  const switchPool = (product: 'residential' | 'premium') => {
    if (product === pool) return;
    patch({
      ludax: { ...ludax, product, device: product === 'premium' ? ludax.device : undefined, asn: product === 'premium' ? ludax.asn : undefined },
      port: LUDAX_GATEWAY.ports[product],
      name: /^(Ludax|LudaxProxy)\b/.test(draft.name) ? ludaxName(product, ludax.country) : draft.name,
    });
    void loadGeo(product).then((g) => {
      const cc = ludax.country.toUpperCase();
      const country = cc && g[cc] ? ludax.country : '';
      const state = country && g[cc]!.s.some(([c]) => c === ludax.state) ? ludax.state : '';
      const city = state && (g[cc]!.c[state] ?? []).some(([c]) => c === ludax.city) ? ludax.city : '';
      if (country !== ludax.country || state !== ludax.state || city !== ludax.city)
        patch({
          ludax: { ...ludax, product, country, state, city, device: product === 'premium' ? ludax.device : undefined, asn: product === 'premium' && country ? ludax.asn : undefined },
          port: LUDAX_GATEWAY.ports[product],
        });
    });
  };
  const setCountry = (country: string) =>
    patch({
      ludax: { ...ludax, country, state: '', city: '', asn: undefined },
      name: /^(Ludax|LudaxProxy)\b/.test(draft.name) ? ludaxName(pool, country) : draft.name,
    });

  return (
    <div className="lx">
      <p className="soft">{t('ludaxIntro')}</p>

      <section className="lx-block">
        <h3><span className="lx-step">1</span>{t('ludaxStepAccount')}</h3>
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
                // A pasted prefix tells the pool: premium-/premi- or resi-.
                const product = /^\s*premi(um)?-/i.test(value) ? 'premium' : /^\s*resi-/i.test(value) ? 'residential' : null;
                if (product) switchPool(product);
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
        {error === 'user' ? <p className="err">{t('ludaxErrUser')}</p> : error === 'password' ? <p className="err">{t('ludaxErrPass')}</p> : null}
      </section>

      <section className="lx-block">
        <h3><span className="lx-step">2</span>{t('ludaxStepPool')}</h3>
        <div className="grid2">
          <div className="field">
            <span>{t('ludaxProduct')}</span>
            <Segmented
              label={t('ludaxProduct')}
              value={pool}
              onChange={switchPool}
              options={[
                { value: 'residential', label: t('ludaxResidential'), sub: t('ludaxPoolSub', String(protocol === 'socks5' ? LUDAX_GATEWAY.socksPorts.residential : LUDAX_GATEWAY.ports.residential)) },
                { value: 'premium', label: t('ludaxPremium'), sub: t('ludaxPoolSub', String(protocol === 'socks5' ? LUDAX_GATEWAY.socksPorts.premium : LUDAX_GATEWAY.ports.premium)) },
              ]}
            />
          </div>
          <div className="field">
            <span>{t('ludaxProtocol')}</span>
            <Segmented
              label={t('ludaxProtocol')}
              value={protocol}
              onChange={(p) => setLudax({ protocol: p })}
              options={[
                { value: 'http', label: 'HTTP', sub: t('ludaxProtoHttpSub') },
                { value: 'socks5', label: 'SOCKS5', sub: t('ludaxProtoSocksSub') },
              ]}
            />
          </div>
        </div>
        <div className="lx-endpoint">
          <span className="hint">{t('ludaxEndpoint')}</span>
          <code>{protocol === 'socks5' ? 'socks5' : 'http'}://{draft.host}:{shownPort}</code>
          <CopyButton text={`${draft.host}:${shownPort}`} />
        </div>
        {protocol === 'socks5' ? <p className="hint">{t('ludaxSocksNote', String(socksPort), String(draft.port))}</p> : null}
        <details className="lx-adv">
          <summary>{t('ludaxGatewayAdv')}</summary>
          <div className="grid2" style={{ marginTop: 8 }}>
            <label className="field">
              {t('profHost')}
              <input type="text" value={draft.host} onChange={(e) => patch({ host: e.target.value.trim() })} />
            </label>
            <label className="field">
              {t('ludaxBrowserPort')}
              <input type="number" value={draft.port} onChange={(e) => patch({ port: Number(e.target.value) })} />
            </label>
          </div>
        </details>
      </section>

      <section className="lx-block">
        <h3>
          <span className="lx-step">3</span>
          {t('ludaxStepLocation')}
          {geo ? <span className="hint lx-count">{t('ludaxPoolCountries', String(countries.length - 1), pool === 'premium' ? t('ludaxPremium') : t('ludaxResidential'))}</span> : null}
        </h3>
        <div className="grid3">
          <div className="field">
            <span>{t('ludaxCountry')}</span>
            <Combo label={t('ludaxCountry')} options={countries} value={ludax.country} onChange={setCountry} placeholder={geo ? t('ludaxAnyCountry') : t('loading')} searchPlaceholder={t('ludaxSearchCountry')} emptyText={t('ludaxNoMatch')} />
          </div>
          <div className="field">
            <span>{t('ludaxState')}</span>
            <Combo
              label={t('ludaxState')}
              options={states}
              value={ludax.state}
              onChange={(state) => setLudax({ state, city: '' })}
              disabled={!ludax.country || states.length < 2}
              placeholder={ludax.country && states.length < 2 ? t('ludaxNoStates') : t('ludaxAnyState')}
              searchPlaceholder={t('ludaxSearchState')}
              emptyText={t('ludaxNoMatch')}
            />
          </div>
          <div className="field">
            <span>{t('ludaxCity')}</span>
            <Combo
              label={t('ludaxCity')}
              options={cities}
              value={ludax.city}
              onChange={(city) => setLudax({ city })}
              disabled={!ludax.state || cities.length < 2}
              placeholder={ludax.state && cities.length < 2 ? t('ludaxNoCities') : t('ludaxAnyCity')}
              searchPlaceholder={t('ludaxSearchCity')}
              emptyText={t('ludaxNoMatch')}
            />
          </div>
        </div>
        {pool === 'premium' ? (
          <div className="grid3">
            <div className="field">
              <span>{t('ludaxAsn')}</span>
              <Combo
                label={t('ludaxAsn')}
                options={asns}
                value={ludax.asn ?? ''}
                onChange={(asn) => setLudax({ asn: asn || undefined })}
                disabled={!ludax.country || asns.length < 2}
                placeholder={!ludax.country ? t('ludaxAsnPickCountry') : asnList && asns.length < 2 ? t('ludaxNoAsns') : asnList ? t('ludaxAnyAsn') : t('loading')}
                searchPlaceholder={t('ludaxSearchAsn')}
                emptyText={t('ludaxNoMatch')}
              />
              {ludax.country && asns.length > 1 ? (
                <span className="hint">{t('ludaxAsnCount', String(asns.length - 1), countries.find((c) => c.value === ludax.country)?.label ?? ludax.country.toUpperCase())}</span>
              ) : null}
            </div>
          </div>
        ) : null}
        {pool === 'premium' ? (
          <div className="field">
            <span>{t('ludaxDevice')}</span>
            <Segmented
              label={t('ludaxDevice')}
              value={ludax.device ?? ''}
              onChange={(device) => setLudax({ device: device || undefined })}
              options={[{ value: '', label: t('ludaxAnyDevice') }, ...PREMIUM_DEVICES.map((d) => ({ value: d, label: DEVICE_NAMES[d] ?? d }))]}
            />
          </div>
        ) : null}
        {error === 'city_needs_state' ? <p className="err">{t('ludaxErrCity')}</p> : null}
      </section>

      <section className="lx-block">
        <h3><span className="lx-step">4</span>{t('ludaxStepRotation')}</h3>
        <Segmented
          label={t('ludaxStepRotation')}
          value={ludax.sticky ? 'sticky' : 'rotating'}
          onChange={(v) => setLudax({ sticky: v === 'sticky', session: ludax.session || newSession() })}
          options={[
            { value: 'sticky', label: t('ludaxSticky'), sub: t('ludaxStickyHint') },
            { value: 'rotating', label: t('ludaxRotating'), sub: t('ludaxRotatingHint') },
          ]}
        />
        {ludax.sticky ? (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span className="hint">{t('ludaxMinutes')}</span>
            {[10, 30, 60, 180, 1000].map((m) => (
              <button key={m} type="button" className={`btn small${ludax.minutes === m ? ' primary' : ''}`} onClick={() => setLudax({ minutes: m })}>
                {m < 60 ? `${m} min` : m === 1000 ? t('ludaxMax') : `${m / 60} h`}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={1000}
              style={{ width: 84 }}
              aria-label={t('ludaxMinutes')}
              value={ludax.minutes}
              onChange={(e) => setLudax({ minutes: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })}
            />
            <button type="button" className="btn small" onClick={() => setLudax({ session: newSession() })}>↻ {t('ludaxNewIp')}</button>
          </div>
        ) : null}
      </section>

      {!error && secret.baseUser && secret.basePassword ? (
        <div className="lx-preview">
          <span className="hint">{t('ludaxPreview')}</span>
          <code>
            {login.username} : ••••{login.password.slice(cleanBasePassword(secret.basePassword).length)} @ {draft.host}:{draft.port}
          </code>
        </div>
      ) : null}
      <p className="hint">{t('ludaxInstantHint')}</p>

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
        {t('ludaxNoAccount')} <a href={siteUrl(pool === 'premium' ? 'pricing' : 'residential', 'ludax_helper')} target="_blank" rel="noreferrer">{t('ludaxSeePlans')}</a>
      </p>
    </div>
  );
}

const DEVICE_NAMES: Record<string, string> = { windows: 'Windows', android: 'Android', ios: 'iOS', macos: 'macOS' };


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
    // Firefox reaches the Ludax gateway over SOCKS5 with each profile's own login, so profiles
    // sharing it are fine there (lib/firefox-proxy.ts).
    for (const s of servers.filter((s) => used.has(s.id) && !(import.meta.env.FIREFOX && ludaxSocksPort(s) !== null))) {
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
