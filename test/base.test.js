import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { word } from '../js/abi.js';
import { rpc, scanForPlayers } from '../js/base.js';
import { BEAT_TOPIC, CONTRACT, RPC_URLS } from '../js/config.js';

/** Stands in for the public RPCs. answer(method, params, url) returns a result or throws. */
function nodes(answer) {
  return mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { method, params } = JSON.parse(body);
    return Response.json({ jsonrpc: '2.0', id: 1, ...(await answer(method, params, url)) });
  });
}
afterEach(() => mock.restoreAll());

test('a failing RPC is skipped, and the one that works is asked first for that method from then on', async () => {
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

test('when every RPC is busy, asking again a little later works', async () => {
  const pauses = [];
  mock.method(globalThis, 'setTimeout', (resume, ms) => { pauses.push(ms); resume(); });
  let refusals = 5;
  nodes(() => (refusals-- > 0 ? { code: -32007, message: '25/second request limit reached' } : { result: '0x2' }));
  assert.equal(await rpc('eth_blockNumber'), '0x2');
  assert.deepEqual(pauses, [600]);
});

test('when every RPC keeps refusing, the reason comes through', async () => {
  mock.method(globalThis, 'setTimeout', (resume) => { resume(); });
  nodes(() => ({ error: { code: -32000, message: 'rate limited' } }));
  await assert.rejects(rpc('eth_blockNumber'), /rate limited/);
});

/** A chain with one play per entry, [block, player]. Like the public RPCs, it won't search logs before logsFrom. */
function chain({ latest, plays, logsFrom = 0 }) {
  const asked = {};
  nodes((method, [query, block], url) => {
    asked[method] = (asked[method] ?? 0) + 1;
    const between = (from, to) => plays.filter(([at]) => at >= from && at <= to)
      .map(([, player]) => ({ address: CONTRACT.toLowerCase(), topics: [BEAT_TOPIC, `0x${word(player)}`] }));
    if (method === 'eth_blockNumber') return { result: `0x${latest.toString(16)}` };
    if (method === 'eth_call') return { result: `0x${word(plays.filter(([at]) => at <= Number(block)).length)}` };
    if (method === 'eth_getBlockReceipts') {
      const elsewhere = { address: `0x${'12'.repeat(20)}`, topics: [BEAT_TOPIC, `0x${word(dee)}`] };
      const renamed = { address: CONTRACT, topics: ['0x99', `0x${word(dee)}`] };
      return { result: [{ logs: [elsewhere] }, { logs: [...between(Number(query), Number(query)), renamed] }] };
    }
    const [from, to] = [Number(query.fromBlock), Number(query.toBlock)];
    if (url === RPC_URLS[0]) return { error: { code: -32011, message: 'request limit reached' } };
    if (to - from >= 50_000) return { error: { code: -32701, message: 'exceed maximum block range: 50000' } };
    if (from < logsFrom) return { error: { code: -32602, message: 'Archive requests require a personal token.' } };
    return { result: between(from, to) };
  });
  return asked;
}
const [ada, bo, cy, dee] = ['aa', 'bb', 'cc', 'dd'].map((byte) => `0x${byte.repeat(20)}`);
const since = 49_000_000;
const latest = since + 26_000_000; // two months, at five blocks a second
const plays = [[since - 5, ada], [since + 1, ada], [since + 9_000_000, bo], [latest - 400_000, cy], [latest - 20, bo]];
const count = (asked) => Object.values(asked).reduce((sum, times) => sum + times);

async function search(until = () => false) {
  const seen = [];
  assert.equal(await scanForPlayers({ since, stop: (found) => { seen.push(...found); return until(seen); } }), latest - 20);
  return seen;
}

test('new players are found in a few requests, latest first', async () => {
  const asked = chain({ latest, plays });
  assert.deepEqual(await search(), [bo, cy, bo, ada]);
  assert.ok(count(asked) < 50, JSON.stringify(asked));
});

test('where logs are too old to search, the blocks themselves are read', async () => {
  const asked = chain({ latest, plays, logsFrom: latest - 1_000_000 });
  assert.deepEqual(await search(), [bo, cy, bo, ada]);
  assert.equal(asked.eth_getBlockReceipts, 2);
  assert.ok(count(asked) < 90, JSON.stringify(asked));
});

test('the search ends as soon as the numbers add up', async () => {
  chain({ latest, plays });
  assert.deepEqual(await search((seen) => seen.includes(cy)), [bo, cy]);
});

test('no log is read while nobody has played', async () => {
  const asked = chain({ latest, plays: plays.slice(0, 1) });
  assert.deepEqual(await search(), []);
  assert.equal(asked.eth_getLogs, undefined);
});
