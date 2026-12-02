/**
 * Offscreen document for one connection check (see lib/fresh-check.ts). It holds a
 * credentialless iframe, which gets a network partition of its own, so the check opens a new
 * connection through the proxy. The result goes back to the worker; the worker then closes
 * this document.
 */
const params = new URLSearchParams(location.search);
const id = params.get('id') ?? '';
const frame = document.createElement('iframe');
frame.setAttribute('credentialless', '');
frame.src = `/checkframe.html?t=${encodeURIComponent(params.get('t') ?? '')}&f=${encodeURIComponent(params.get('f') ?? '')}`;
addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
  void chrome.runtime.sendMessage({ type: 'checkResult', id, result: e.data });
});
document.body.appendChild(frame);
