import assert from 'node:assert/strict';
import { test } from 'node:test';
import { labelOf, standings } from '../js/ranking.js';

const address = (digit) => `0x${String(digit).repeat(40)}`;
const player = (digit, count, name = '') => ({ address: address(digit), count, name });

test('most beats first, equal counts share a rank, and the Alpha leads its equals', () => {
  const { ranked } = standings({
    total: 21,
    alpha: address(3),
    players: [player(1, 2), player(2, 7), player(3, 7), player(4, 5), player(5, 0)],
  });
  assert.deepEqual(ranked.map(({ address: a, rank }) => [a[2], rank]), [['3', 1], ['2', 1], ['4', 3], ['1', 4]]);
});

test('beats nobody accounts for are reported', () => {
  assert.equal(standings({ total: 10, alpha: '0x', players: [player(1, 4), player(2, 3)] }).unlisted, 3);
});

test('a chosen name beats a Basename, which beats the address', () => {
  const basenames = new Map([[address(1), 'monta.base.eth']]);
  assert.equal(labelOf(player(1, 1, 'Monta'), basenames), 'Monta');
  assert.equal(labelOf(player(1, 1), basenames), 'monta.base.eth');
  assert.equal(labelOf(player(2, 1), basenames), '0x2222…2222');
});

test('names lose control and direction characters but keep everything else', () => {
  assert.equal(labelOf(player(1, 1, '\u202Eevil\u0000 <b>🦍</b>\u200F ')), 'evil <b>🦍</b>');
  assert.equal(labelOf(player(1, 1, '\u202E \u0007')), '0x1111…1111', 'nothing left means no name');
});
