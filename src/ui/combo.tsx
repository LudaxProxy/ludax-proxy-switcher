/**
 * A searchable picker (country / state / city / time zone / language): a button that opens a
 * list with a search field. Typing on the closed button opens it already filtered ("u" goes
 * to the countries starting with U), arrows move, Enter picks, Escape closes.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

export type ComboOption = { value: string; label: string; flag?: string; hint?: string };

const MAX_SHOWN = 300;

export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Best matches first: label starts with the query, then a word starts with it, then contains. */
export function filterOptions(options: ComboOption[], query: string): ComboOption[] {
  const q = fold(query.trim());
  if (!q) return options;
  const scored: [number, ComboOption][] = [];
  for (const o of options) {
    const label = fold(o.label);
    const value = o.value.toLowerCase();
    const hint = o.hint ? fold(o.hint) : '';
    const score =
      label.startsWith(q) || value === q || hint === q
        ? 0
        : label.split(/[\s,()·/-]+/).some((w) => w.startsWith(q)) || hint.startsWith(q)
          ? 1
          : label.includes(q) || value.includes(q)
            ? 2
            : -1;
    if (score >= 0) scored.push([score, o]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, o]) => o);
}

/** Flag code for "Worldwide" (no country chosen): drawn as a globe. */
export const WORLD = 'world';

export function Flag({ cc, size = 18 }: { cc?: string | null; size?: number }) {
  if (cc === WORLD)
    return (
      <svg className="flag globe" width={size} height={Math.round(size * 0.67)} viewBox="0 0 24 16" aria-hidden>
        <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
          <circle cx="12" cy="8" r="6.6" />
          <path d="M5.4 8h13.2M12 1.4c2 1.9 2.9 4.1 2.9 6.6s-.9 4.7-2.9 6.6M12 1.4C10 3.3 9.1 5.5 9.1 8s.9 4.7 2.9 6.6" />
        </g>
      </svg>
    );
  if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return <span className="flag none" style={{ width: size, height: Math.round(size * 0.67) }} aria-hidden />;
  return (
    <img
      className="flag"
      src={`/flags/${cc.toUpperCase()}.svg`}
      width={size}
      height={Math.round(size * 0.67)}
      alt=""
      onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')}
    />
  );
}

export function Combo({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = 'Search…',
  emptyText = 'No match',
  disabled,
  label,
  compact,
}: {
  options: ComboOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);
  const matches = useMemo(() => filterOptions(options, query), [options, query]);
  const shown = matches.slice(0, MAX_SHOWN);

  const show = (seed = '') => {
    if (disabled) return;
    setQuery(seed);
    const r = trigger.current?.getBoundingClientRect();
    setUp(!!r && innerHeight - r.bottom < 340 && r.top > innerHeight - r.bottom);
    setOpen(true);
    const i = seed ? 0 : Math.max(0, options.findIndex((o) => o.value === value));
    setActive(i);
  };
  const close = (focus = true) => {
    setOpen(false);
    setQuery('');
    if (focus) trigger.current?.focus();
  };
  const pick = (o: ComboOption | undefined) => {
    if (!o) return;
    onChange(o.value);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const row = (o: ComboOption): ReactNode => (
    <>
      {o.flag !== undefined ? <Flag cc={o.flag} /> : null}
      <span className="combo-label">{o.label}</span>
      {o.hint ? <span className="combo-hint">{o.hint}</span> : null}
    </>
  );

  return (
    <div className={`combo${compact ? ' compact' : ''}`} ref={root}>
      <button
        ref={trigger}
        type="button"
        className="combo-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label ? `${label}: ${selected?.label ?? placeholder}` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            show();
          } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\S/.test(e.key)) {
            e.preventDefault();
            show(e.key);
          }
        }}
      >
        {selected ? row(selected) : <span className="combo-label muted">{placeholder}</span>}
        <svg className="combo-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div className={`combo-pop${up ? ' up' : ''}`} role="dialog" aria-label={label}>
          <div className="combo-search">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              autoFocus
              type="text"
              value={query}
              placeholder={searchPlaceholder}
              role="combobox"
              aria-controls={listId}
              aria-expanded
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              spellCheck={false}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(shown.length - 1, a + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === 'PageDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(shown.length - 1, a + 8));
                } else if (e.key === 'PageUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 8));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  pick(shown[active]);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  close();
                } else if (e.key === 'Tab') close(false);
              }}
            />
          </div>
          <ul className="combo-list" role="listbox" id={listId} ref={list}>
            {shown.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.value === value}
                className={i === active ? 'active' : undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
              >
                {row(o)}
                {o.value === value ? (
                  <svg className="combo-check" width="14" height="14" viewBox="0 0 16 16" aria-hidden>
                    <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </li>
            ))}
            {!shown.length ? <li className="combo-empty">{emptyText}</li> : null}
            {matches.length > MAX_SHOWN ? <li className="combo-empty">{matches.length - MAX_SHOWN} more: type to narrow</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** A row of mutually exclusive buttons (pool, protocol, rotation). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; sub?: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          <span>{o.label}</span>
          {o.sub ? <small>{o.sub}</small> : null}
        </button>
      ))}
    </div>
  );
}
