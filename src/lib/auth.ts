/**
 * Which login to give Chrome when something asks for one. The rules:
 *  - only proxy challenges (details.isProxy) are ever answered: a website's own login prompt
 *    gets nothing from us and Chrome shows its normal dialog;
 *  - only the profile whose server (host:port) is the one asking gets its login;
 *  - only profiles the current mode (or the running test) actually uses are candidates;
 *  - at most MAX_ATTEMPTS answers per request, then we cancel (no login loop).
 */
import { serverKey, supportsAuth, type Credential, type ServerProfile } from './model';

export const MAX_ATTEMPTS = 2;

export type AuthChallenge = {
  isProxy: boolean;
  challenger: { host: string; port: number };
  requestId: string;
};

export type AuthDecision =
  | { action: 'ignore' }
  | { action: 'answer'; credential: { username: string; password: string }; profileId: string }
  | { action: 'cancel'; server: string };

export function decideAuth(
  challenge: AuthChallenge,
  candidates: ServerProfile[],
  secrets: Record<string, Credential>,
  attempts: number,
): AuthDecision {
  if (!challenge.isProxy) return { action: 'ignore' };
  const key = serverKey(challenge.challenger);
  const match = candidates.find((p) => supportsAuth(p.scheme) && serverKey(p) === key && secrets[p.id]?.username);
  if (!match) return { action: 'ignore' };
  if (attempts >= MAX_ATTEMPTS) return { action: 'cancel', server: key };
  const { username, password } = secrets[match.id]!;
  return { action: 'answer', credential: { username, password }, profileId: match.id };
}

/**
 * Counts answers per request id (and remembers which server got them, so a request that then
 * fails can be reported as a login problem). Old entries are dropped so the map stays small.
 */
export class AttemptTracker {
  private counts = new Map<string, { n: number; server: string }>();
  constructor(private readonly limit = 500) {}
  get(id: string): number {
    return this.counts.get(id)?.n ?? 0;
  }
  server(id: string): string | null {
    return this.counts.get(id)?.server ?? null;
  }
  bump(id: string, server = ''): number {
    const n = this.get(id) + 1;
    this.counts.delete(id);
    this.counts.set(id, { n, server });
    while (this.counts.size > this.limit) this.counts.delete(this.counts.keys().next().value!);
    return n;
  }
  clear(id: string): void {
    this.counts.delete(id);
  }
}
