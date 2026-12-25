import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  attributionSuffix, decodeAggregate3, decodeString, encodeAggregate3, encodeString, keccak256, namehash, toHex, utf8, word,
} from '../js/abi.js';
import { BEAT_TOPIC, BUILDER_CODE, CONTRACT, FN } from '../js/config.js';

const keccak = (text) => toHex(keccak256(utf8(text)));

test('Keccak-256 matches published vectors, including input longer than one block', () => {
  assert.equal(keccak(''), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(keccak('abc'), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
  assert.equal(keccak('a'.repeat(200)), '96ea54061def936c4be90b518992fdc6f12f535068a256229aca54267b4d084d');
});

test('selectors and event topic belong to the contract in this repo', () => {
  const signatures = {
    total: 'chestBeats()',
    countOf: 'gorillaBeats(address)',
    nameOf: 'gorillaNames(address)',
    beat: 'beatChest()',
    alpha: 'alphaGorilla()',
    setName: 'setGorillaName(string)',
  };
  assert.deepEqual(Object.keys(FN), Object.keys(signatures));
  const source = readFileSync(new URL('../GorillaCounter.sol', import.meta.url), 'utf8');
  for (const [key, signature] of Object.entries(signatures)) {
    assert.equal(FN[key], `0x${keccak(signature).slice(0, 8)}`, signature);
    assert.match(source, new RegExp(`\\b${signature.split('(')[0]}\\b`));
  }
  const [, name, args] = source.match(/event (\w+)\(([^)]*beats[^)]*)\)/i);
  assert.equal(BEAT_TOPIC, `0x${keccak(`${name}(${args.split(',').map((arg) => arg.trim().split(' ')[0]).join(',')})`)}`);
});

test('namehash matches the ENS examples', () => {
  assert.equal(toHex(namehash('')), '0'.repeat(64));
  assert.equal(toHex(namehash('foo.eth')), 'de9b09fd7c5f901e23a3f19fecc54828e9c848539801e86591bd9801b019f84f');
});

test('strings survive the trip through the ABI in any script', () => {
  for (const text of ['Monta', 'Гора 🦍', '猩猩', 'x'.repeat(32), 'x'.repeat(33)]) {
    assert.equal(decodeString(`0x${encodeString(text)}`), text);
  }
  assert.equal(decodeString('0x'), '');
  assert.equal(decodeString(`0x${word(32)}${word(5000)}${'61'.repeat(64)}`), '', 'absurd lengths are ignored');
});

test('aggregate3 lays out calls and reads back failures as null', () => {
  const data = encodeAggregate3([{ to: CONTRACT, data: FN.total }, { to: CONTRACT, data: FN.countOf + word(1) }]);
  assert.equal(data.slice(0, 10), '0x82ad56cb');
  assert.equal((data.length - 10) % 64, 0);
  const reply = `0x${[32, 2, 64, 192, 1, 64, 32, 7, 0, 64, 0].map(word).join('')}`;
  assert.deepEqual(decodeAggregate3(reply), [`0x${word(7)}`, null]);
});

test('the builder code is encoded the way ERC-8021 schema 0 asks for', () => {
  const suffix = attributionSuffix(BUILDER_CODE);
  assert.equal(suffix, `${toHex(utf8(BUILDER_CODE))}0b00${'8021'.repeat(8)}`);
  // Read it the way an indexer does, from the end of the calldata.
  const calldata = FN.beat + suffix;
  assert.ok(calldata.endsWith('8021'.repeat(8)));
  const size = parseInt(calldata.slice(-36, -34), 16);
  assert.equal(Buffer.from(calldata.slice(-36 - size * 2, -36), 'hex').toString(), BUILDER_CODE);
});
