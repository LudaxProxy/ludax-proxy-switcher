/**
 * Runs the connection check over a NEW connection every time.
 *
 * Chrome keeps the tunnel through the proxy open and reuses it for later requests to the same
 * check server, even after the proxy settings are applied again (measured in tests/e2e). A
 * rotating proxy picks its exit IP per connection, so a reused tunnel kept showing the same IP
 * after "Check again". A credentialless iframe gets its own network partition, tied to the page
 * that holds it, so the check runs in such an iframe inside an offscreen document that is
 * created for one check and closed afterwards: every check opens a fresh tunnel. If the
 * offscreen document cannot be used, the check runs in the worker as before.
 */
import { checkIdentity, type CheckError, type Identity } from './whoami';
import { newCheckConnection } from './firefox-proxy';

type Opts = { timeoutMs?: number; fallback?: boolean };
type Result = Identity | CheckError;

const pending = new Map<string, (r: Result) => void>();
let queue: Promise<unknown> = Promise.resolve();

/** Called by the worker's message listener when the offscreen check reports back. */
export function deliverCheckResult(id: string, result: Result) {
  pending.get(id)?.(result);
}

async function closeOffscreen() {
  try {
    await chrome.offscreen.closeDocument();
  } catch {
    /* none open */
  }
}

async function viaOffscreen({ timeoutMs = 12_000, fallback = true }: Opts): Promise<Result> {
  const id = crypto.randomUUID();
  const url = `/offscreen.html?id=${id}&t=${timeoutMs}&f=${fallback ? 1 : 0}`;
  const result = new Promise<Result | null>((resolve) => {
    // The check itself times out after timeoutMs per request (up to three with fallbacks).
    const timer = setTimeout(() => resolve(null), timeoutMs * (fallback ? 3 : 1) + 5000);
    pending.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
  });
  try {
    await closeOffscreen();
    await chrome.offscreen.createDocument({
      url,
      reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING],
      justification: 'Runs the connection check in a fresh network partition so each check opens a new connection.',
    });
    const r = await result;
    return r ?? { error: 'timeout' };
  } finally {
    pending.delete(id);
    await closeOffscreen();
  }
}

export function freshCheck(opts: Opts = {}): Promise<Result> {
  const run = async (): Promise<Result> => {
    // Firefox has no offscreen documents; its proxy listener gives each check its own
    // connection instead (a new isolation key).
    if (import.meta.env.FIREFOX) {
      newCheckConnection();
      return checkIdentity(opts);
    }
    if (!chrome.offscreen?.createDocument) return checkIdentity(opts);
    try {
      return await viaOffscreen(opts);
    } catch {
      return checkIdentity(opts);
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}
