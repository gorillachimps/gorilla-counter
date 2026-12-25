// Reads from Base: JSON-RPC with fallbacks, batched through Multicall3.

import { BEAT_TOPIC, CONTRACT, FN, RPC_URLS } from './config.js';
import {
  decodeAddress, decodeAggregate3, decodeString, decodeUint, encodeAggregate3,
  fromHex, keccak256, namehash, toHex, utf8, word,
} from './abi.js';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const LOG_WINDOW = 10_000; // the most blocks public RPCs allow per eth_getLogs
const PARALLEL = 6;

let current = 0; // the RPC that answered last goes first next time

export async function rpc(method, params = []) {
  let failure;
  for (let tried = 0; tried < RPC_URLS.length; tried++) {
    const index = (current + tried) % RPC_URLS.length;
    try {
      const response = await fetch(RPC_URLS[index], {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(8000),
      });
      const { result, error } = await response.json();
      if (error || result === undefined) throw new Error(error?.message ?? `${method} failed`);
      current = index;
      return result;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Many contract reads in one request. A read that reverts comes back as null. */
export async function read(calls) {
  const results = [];
  for (let i = 0; i < calls.length; i += 120) {
    const data = encodeAggregate3(calls.slice(i, i + 120));
    results.push(...decodeAggregate3(await rpc('eth_call', [{ to: MULTICALL3, data }, 'latest'])));
  }
  return results;
}

/** One consistent look at the contract: its total, its Alpha, and the count and chosen name of each address. */
export async function readPlayers(addresses) {
  const [total, alpha, ...rest] = await read([
    { to: CONTRACT, data: FN.total },
    { to: CONTRACT, data: FN.alpha },
    ...addresses.flatMap((address) => [
      { to: CONTRACT, data: FN.countOf + word(address) },
      { to: CONTRACT, data: FN.nameOf + word(address) },
    ]),
  ]);
  if (total === null) throw new Error('The contract did not answer');
  return {
    total: decodeUint(total),
    alpha: decodeAddress(alpha),
    players: addresses.map((address, i) => ({
      address,
      count: decodeUint(rest[i * 2]),
      name: decodeString(rest[i * 2 + 1]),
    })),
  };
}

/**
 * Finds players nobody has listed yet. Walks back from the newest block and hands over the
 * addresses of each step; stop() ends the walk as soon as the numbers add up.
 */
export async function scanForPlayers({ since, stop }) {
  const latest = decodeUint(await rpc('eth_blockNumber'));
  for (let top = latest; top > since; top -= LOG_WINDOW * PARALLEL) {
    const windows = [];
    for (let i = 0; i < PARALLEL && top - i * LOG_WINDOW > since; i++) {
      const to = top - i * LOG_WINDOW;
      const from = Math.max(since + 1, to - LOG_WINDOW + 1);
      windows.push(rpc('eth_getLogs', [{
        address: CONTRACT,
        topics: [BEAT_TOPIC],
        fromBlock: `0x${from.toString(16)}`,
        toBlock: `0x${to.toString(16)}`,
      }]));
    }
    const logs = (await Promise.all(windows)).flat();
    if (await stop(logs.map((log) => decodeAddress(log.topics[1])))) break;
  }
  return latest;
}

/** Waits for a transaction. True if it worked, false if it reverted, null if it is still pending. */
export async function settled(hash, timeout = 90_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const receipt = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
    if (receipt) return Number(receipt.status) === 1;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return null;
}

// Basenames. A reverse record is only a claim, so a name counts once it also points back here.
const RESOLVERS = [
  '0xC6d566A56A1aFf6508b41f6c90ff131615583BCD',
  '0x426fA03fB86E510d0Dd9F70335Cf102a98b10875',
];
const REVERSE_ROOT = namehash('80002105.reverse'); // 80002105 is Base's ENSIP-11 coin type

export function reverseNode(address) {
  const label = keccak256(utf8(address.slice(2).toLowerCase()));
  return toHex(keccak256(fromHex(toHex(REVERSE_ROOT) + toHex(label))));
}

/** The Basename of each address, as a Map. Addresses without one map to ''. */
export async function lookUpBasenames(addresses) {
  const ask = (selector, nodes) => read(nodes.flatMap((node) => RESOLVERS.map((to) => ({ to, data: selector + node }))));
  const answers = (list, i) => list.slice(i * RESOLVERS.length, (i + 1) * RESOLVERS.length);

  const claims = await ask('0x691f3431', addresses.map(reverseNode)); // name(bytes32)
  const names = addresses.map((_, i) => answers(claims, i).map(decodeString).find(Boolean) ?? '');
  const owners = await ask('0x3b3b57de', names.map((name) => toHex(namehash(name)))); // addr(bytes32)
  return new Map(addresses.map((address, i) =>
    [address, answers(owners, i).some((owner) => decodeAddress(owner) === address) ? names[i] : '']));
}
