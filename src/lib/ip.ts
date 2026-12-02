/**
 * Public-address parsing (IPv4 and IPv6, RFC 5952 text), ported from the Ludax website's
 * free IP lookup tool. Private, reserved and special-purpose ranges are not public.
 */
export type ParsedIp = { family: 4 | 6; value: bigint; text: string };

const V4_PART = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const HEXTET = /^[0-9a-f]{1,4}$/;

function parseV4(text: string): bigint | null {
  const parts = text.split('.');
  if (parts.length !== 4 || !parts.every((p) => V4_PART.test(p))) return null;
  return parts.reduce((acc, p) => (acc << 8n) | BigInt(Number(p)), 0n);
}

function parseV6(text: string): bigint | null {
  let head = text.toLowerCase();
  let tail: bigint | null = null;
  const lastColon = head.lastIndexOf(':');
  if (head.includes('.', lastColon)) {
    tail = parseV4(head.slice(lastColon + 1));
    if (tail === null) return null;
    head = head.slice(0, lastColon + 1) + '0:0';
  }
  const halves = head.split('::');
  if (halves.length > 2) return null;
  const split = (s: string) => (s === '' ? [] : s.split(':'));
  const left = split(halves[0]!);
  const right = halves.length === 2 ? split(halves[1]!) : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...left, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...right];
  if (groups.length !== 8 || !groups.every((g) => HEXTET.test(g))) return null;
  let value = groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n);
  if (tail !== null) value = (value & ~0xffffffffn) | tail;
  return value;
}

function v4Text(value: bigint) {
  return [24n, 16n, 8n, 0n].map((s) => Number((value >> s) & 255n)).join('.');
}

function v6Text(value: bigint) {
  const groups = Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(112 - 16 * i)) & 0xffffn));
  let best = -1;
  let bestLen = 1;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLen) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (best < 0) return hex.join(':');
  return `${hex.slice(0, best).join(':')}::${hex.slice(best + bestLen).join(':')}`;
}

type Net = { family: 4 | 6; base: bigint; bits: number };
const net = (family: 4 | 6, text: string, bits: number): Net => ({
  family,
  base: (family === 4 ? parseV4(text) : parseV6(text))!,
  bits,
});

const SPECIAL: Net[] = [
  ...(
    [
      ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
      ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24],
      ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24],
      ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
    ] as const
  ).map(([t, b]) => net(4, t, b)),
  ...(
    [
      ['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48],
      ['100::', 64], ['100:0:0:1::', 64], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
      ['2620:4f:8000::', 48], ['3fff::', 20], ['5f00::', 16], ['fc00::', 7], ['fe80::', 10],
      ['ff00::', 8], ['::', 3], ['4000::', 2], ['8000::', 1],
    ] as const
  ).map(([t, b]) => net(6, t, b)),
];

function inNet(n: Net, family: 4 | 6, value: bigint) {
  if (n.family !== family) return false;
  const shift = BigInt((family === 4 ? 32 : 128) - n.bits);
  return value >> shift === n.base >> shift;
}

/** A public address typed as IPv4 or IPv6, or null (private, reserved, special or not an address). */
export function parsePublicIp(input: string): ParsedIp | null {
  const text = input.trim();
  if (!text || text.length > 64 || /[^0-9a-fA-F:.]/.test(text)) return null;
  const family: 4 | 6 = text.includes(':') ? 6 : 4;
  const value = family === 4 ? parseV4(text) : parseV6(text);
  if (value === null) return null;
  if (SPECIAL.some((n) => inNet(n, family, value))) return null;
  return { family, value, text: family === 4 ? v4Text(value) : v6Text(value) };
}
