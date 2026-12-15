/**
 * Chrome's network error codes, explained for people. ERR_TUNNEL_CONNECTION_FAILED in particular
 * does not mean "not responding": the proxy answered, but refused to open the connection.
 */
import { t } from '../i18n/t';

export type NetCause = 'unreachable' | 'refused' | 'socks' | 'cert' | 'auth' | 'other';

export function netCause(code: string): NetCause {
  const c = code.replace(/^net::/, '');
  if (/^ERR_(PROXY_CONNECTION_FAILED|PROXY_TIMEOUT|MANDATORY_PROXY_CONFIGURATION_FAILED)$/.test(c)) return 'unreachable';
  if (/^ERR_TUNNEL_CONNECTION_FAILED$|^ERR_HTTPS_PROXY_TUNNEL_RESPONSE/.test(c)) return 'refused';
  if (/^ERR_SOCKS_/.test(c)) return 'socks';
  if (/^ERR_PROXY_CERTIFICATE_INVALID$/.test(c)) return 'cert';
  if (/^ERR_PROXY_AUTH_/.test(c)) return 'auth';
  return 'other';
}

export function explainNetError(code: string): string {
  const c = code.replace(/^net::/, '');
  if (c === 'FIREFOX_PAC_NEEDS_PRIVATE_WINDOWS') return t('netFirefoxPac');
  switch (netCause(c)) {
    case 'unreachable':
      return t('netUnreachable', c);
    case 'refused':
      return t('netRefused', c);
    case 'socks':
      return t('netSocks', c);
    case 'cert':
      return t('netCert', c);
    case 'auth':
      return t('netAuth', c);
    default:
      return t('healthDown', c);
  }
}
