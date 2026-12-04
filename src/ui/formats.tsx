/**
 * The proxy line formats the list parser accepts (src/lib/parse.ts), shown next to the paste
 * boxes of the tester and the import page, so people see what to paste before they paste it.
 */
import { t } from '../i18n/t';

export const FORMATS: [format: string, example: string][] = [
  ['host:port', '203.0.113.7:8080'],
  ['host:port:user:pass', 'gw.example.com:7777:alice:s3cret'],
  ['user:pass@host:port', 'alice:s3cret@gw.example.com:7777'],
  ['scheme://…', 'socks5://198.51.100.4:1080'],
];

/** The paste box's placeholder: one example per format. */
export const FORMAT_PLACEHOLDER = FORMATS.map(([, example]) => example).join('\n');

export function FormatPreview() {
  return (
    <div className="fmt" role="note" aria-label={t('fmtTitle')}>
      <div className="fmt-head">
        <b>{t('fmtTitle')}</b>
        <span className="muted">{t('fmtSchemes')}</span>
      </div>
      <dl>
        {FORMATS.map(([format, example]) => (
          <div key={format}>
            <dt className="mono">{format}</dt>
            <dd className="mono">{example}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">{t('fmtNote')}</p>
    </div>
  );
}
