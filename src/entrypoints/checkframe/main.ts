/** Runs one connection check inside the offscreen document's credentialless iframe. */
import { checkIdentity } from '../../lib/whoami';

const params = new URLSearchParams(location.search);
const timeoutMs = Number(params.get('t')) || 12_000;
const fallback = params.get('f') !== '0';
void checkIdentity({ timeoutMs, fallback }).then(
  (result) => parent.postMessage(result, location.origin),
  () => parent.postMessage({ error: 'network' }, location.origin),
);
