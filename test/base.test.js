import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { word } from '../js/abi.js';
import { rpc, scanForPlayers } from '../js/base.js';
import { RPC_URLS } from '../js/config.js';

/** Stands in for the public RPCs. answer(method, params, url) returns a result or throws. */
function nodes(answer) {
  return mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { method, params } = JSON.parse(body);
    return Response.json({ jsonrpc: '2.0', id: 1, ...(await answer(method, params, url)) });
  });
}
afterEach(() => mock.restoreAll());

test('a failing RPC is skipped and the one that works is asked first from then on', async () => {
  const asked = [];
  nodes((method, params, url) => {
    asked.push(url);
    if (url === RPC_URLS[0]) throw new Error('offline');
    return { result: '0x1' };
  });
  assert.equal(await rpc('eth_blockNumber'), '0x1');
  assert.equal(await rpc('eth_blockNumber'), '0x1');
  assert.deepEqual(asked, [RPC_URLS[0], RPC_URLS[1], RPC_URLS[1]]);
});

test('when every RPC refuses, the reason comes through', async () => {
  nodes(() => ({ error: { code: -32000, message: 'rate limited' } }));
  await assert.rejects(rpc('eth_blockNumber'), /rate limited/);
});

test('the log scan covers every block once, in ranges public RPCs accept, and can stop early', async () => {
  const since = 1_000_000;
  const latest = since + 187_654;
  const player = `0x${'ab'.repeat(20)}`;
  let ranges = [];
  nodes((method, [query]) => {
    if (method === 'eth_blockNumber') return { result: `0x${latest.toString(16)}` };
    const range = [Number(query.fromBlock), Number(query.toBlock)];
    ranges.push(range);
    return { result: range[1] === latest ? [{ topics: ['0x', `0x${word(player)}`] }] : [] };
  });

  const seen = [];
  assert.equal(await scanForPlayers({ since, stop: (found) => { seen.push(...found); return false; } }), latest);
  assert.deepEqual(seen, [player]);
  ranges.sort((a, b) => a[0] - b[0]);
  assert.equal(ranges[0][0], since + 1);
  assert.equal(ranges.at(-1)[1], latest);
  ranges.forEach(([from, to], i) => {
    assert.ok(to - from < 10_000);
    if (i) assert.equal(from, ranges[i - 1][1] + 1);
  });

  const everything = ranges.length;
  ranges = [];
  await scanForPlayers({ since, stop: () => true });
  assert.ok(ranges.length < everything);
});
