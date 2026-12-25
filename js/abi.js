// The handful of ABI shapes this app needs, plus Keccak-256 and ENS namehash. No dependencies.

const WORD = 64; // hex characters in 32 bytes
export const utf8 = (text) => new TextEncoder().encode(text);
export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const fromHex = (hex) => Uint8Array.from(hex.replace(/^0x/, '').match(/../g) ?? [], (b) => parseInt(b, 16));

export const word = (value) => BigInt(value).toString(16).padStart(WORD, '0');
const padEnd = (hex) => hex.padEnd(Math.ceil(hex.length / WORD) * WORD, '0');

/** Arguments for f(string): offset, byte length, padded bytes. */
export function encodeString(text) {
  const bytes = utf8(text);
  return word(32) + word(bytes.length) + padEnd(toHex(bytes));
}

export function decodeUint(hex) {
  return !hex || hex === '0x' ? 0 : Number(BigInt(hex.slice(0, 2 + WORD)));
}

export function decodeAddress(hex) {
  return hex && hex.length >= 2 + WORD ? `0x${hex.slice(2 + 24, 2 + WORD)}` : '0x';
}

/** A returned string. Anything malformed or oversized reads as empty. */
export function decodeString(hex) {
  if (!hex || hex.length < 2 + 2 * WORD) return '';
  const body = hex.slice(2);
  const start = Number(BigInt(`0x${body.slice(0, WORD)}`)) * 2;
  const length = Number(BigInt(`0x${body.slice(start, start + WORD) || 0}`));
  if (!length || length > 256 || body.length < start + WORD + length * 2) return '';
  return new TextDecoder().decode(fromHex(body.slice(start + WORD, start + WORD + length * 2)));
}

/** Calldata for Multicall3.aggregate3((address,bool,bytes)[]), letting each call fail on its own. */
export function encodeAggregate3(calls) {
  const tuples = calls.map(({ to, data }) => {
    const body = data.slice(2);
    return word(to) + word(1) + word(96) + word(body.length / 2) + padEnd(body);
  });
  let offset = tuples.length * 32;
  const heads = tuples.map((tuple) => {
    const head = word(offset);
    offset += tuple.length / 2;
    return head;
  });
  return `0x82ad56cb${word(32)}${word(calls.length)}${heads.join('')}${tuples.join('')}`;
}

/** The (bool,bytes)[] that aggregate3 returns: hex data for calls that worked, null for the rest. */
export function decodeAggregate3(hex) {
  const body = hex.slice(2);
  const at = (byte) => Number(BigInt(`0x${body.slice(byte * 2, byte * 2 + WORD)}`));
  const list = at(0);
  return Array.from({ length: at(list) }, (_, i) => {
    const tuple = list + 32 + at(list + 32 + i * 32);
    const bytes = tuple + at(tuple + 32);
    const length = at(bytes);
    return at(tuple) ? `0x${body.slice((bytes + 32) * 2, (bytes + 32 + length) * 2)}` : null;
  });
}

const MASK = (1n << 64n) - 1n;
const rotl = (x, n) => ((x << n) | (x >> (64n - n))) & MASK;
const RATE = 136;

// Round constants and rotation offsets, derived the way FIPS 202 defines them.
const ROUND = [];
for (let round = 0, lfsr = 1; round < 24; round++) {
  let constant = 0n;
  for (let j = 0; j < 7; j++) {
    if (lfsr & 1) constant |= 1n << BigInt((1 << j) - 1);
    lfsr = lfsr & 0x80 ? ((lfsr << 1) ^ 0x171) : lfsr << 1;
  }
  ROUND.push(constant);
}
const WALK = [];
for (let t = 0, x = 1, y = 0; t < 24; t++) {
  [x, y] = [y, (2 * x + 3 * y) % 5];
  WALK.push([x + 5 * y, BigInt((((t + 1) * (t + 2)) / 2) % 64)]);
}

/** Keccak-256 as Ethereum uses it (0x01 padding, not SHA3's 0x06). */
export function keccak256(input) {
  const padded = new Uint8Array((Math.floor(input.length / RATE) + 1) * RATE);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;

  const lanes = new BigUint64Array(padded.buffer);
  const s = new Array(25).fill(0n);
  for (let block = 0; block < lanes.length; block += RATE / 8) {
    for (let i = 0; i < RATE / 8; i++) s[i] ^= lanes[block + i];
    for (const constant of ROUND) {
      const column = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
      for (let i = 0; i < 25; i++) s[i] ^= column[(i + 4) % 5] ^ rotl(column[(i + 1) % 5], 1n);
      let carried = s[1];
      for (const [to, by] of WALK) [s[to], carried] = [rotl(carried, by), s[to]];
      for (let y = 0; y < 25; y += 5) {
        const row = s.slice(y, y + 5);
        for (let x = 0; x < 5; x++) s[y + x] = row[x] ^ (~row[(x + 1) % 5] & MASK & row[(x + 2) % 5]);
      }
      s[0] ^= constant;
    }
  }
  return new Uint8Array(new BigUint64Array(s.slice(0, 4)).buffer);
}

const join = (a, b) => {
  const both = new Uint8Array(64);
  both.set(a);
  both.set(b, 32);
  return both;
};

/** ENS namehash. */
export function namehash(name) {
  return name.split('.').filter(Boolean)
    .reduceRight((node, label) => keccak256(join(node, keccak256(utf8(label)))), new Uint8Array(32));
}

/**
 * ERC-8021 attribution suffix, without the 0x: the builder codes, their length in one byte,
 * schema id 0, then the 16-byte marker that indexers look for at the very end of the calldata.
 */
export function attributionSuffix(...codes) {
  const bytes = utf8(codes.join(','));
  return `${toHex(bytes)}${bytes.length.toString(16).padStart(2, '0')}00${'8021'.repeat(8)}`;
}
