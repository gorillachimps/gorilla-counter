// Reads from Base: JSON-RPC with fallbacks, batched through Multicall3.

import { BEAT_TOPIC, CONTRACT, FN, RPC_URLS } from './config.js';
import {
  decodeAddress, decodeAggregate3, decodeString, decodeUint, encodeAggregate3,
  fromHex, keccak256, namehash, toHex, utf8, word,
} from './abi.js';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const LOG_WINDOW = 50_000; // the most blocks any of these RPCs searches in one eth_getLogs

// Which RPC to ask first for each method: whichever answered last time. PublicNode is the one that searches logs.
const favourite = { eth_getLogs: 1 };
const PAUSES = [0, 600, 1800]; // they count requests per second and per IP address, which whole offices share

export async function rpc(method, params = [], pauses = PAUSES) {
  let failure;
  for (const pause of pauses) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause));
    for (let tried = 0; tried < RPC_URLS.length; tried++) {
      const index = ((favourite[method] ?? 0) + tried) % RPC_URLS.length;
      try {
        const response = await fetch(RPC_URLS[index], {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          signal: AbortSignal.timeout(8000),
        });
        const { result, error, message } = await response.json(); // some refusals are not JSON-RPC, just a message
        if (error || result === undefined) throw new Error(error?.message ?? message ?? `${method} failed`);
        favourite[method] = index;
        return result;
      } catch (error) {
        failure = error;
      }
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
 * Finds players nobody has listed yet, latest first. Base makes five blocks a second, far too many to read, so this
 * follows the contract's running total instead: halve the range, drop any half in which it stayed the same, and
 * repeat. A range that is short enough is searched for events in one go. RPCs charge for searching older ones, so
 * there it goes on to the very block and reads that. stop() gets the addresses found each time and ends the search
 * once the numbers add up.
 */
export async function scanForPlayers({ since, stop }) {
  const hex = (block) => `0x${block.toString(16)}`;
  const totalAt = async (block) => decodeUint(await rpc('eth_call', [{ to: CONTRACT, data: FN.total }, hex(block)]));

  const latest = decodeUint(await rpc('eth_blockNumber')) - 20; // not every RPC has the last few seconds yet
  if (latest <= since) return since;
  const ranges = [{ after: since, upTo: latest, before: await totalAt(since), by: await totalAt(latest) }];
  let searchable = true;
  while (ranges.length) {
    const { after, upTo, before, by } = ranges.pop();
    if (before === by) continue;
    let logs;
    if (upTo - after === 1) {
      logs = (await rpc('eth_getBlockReceipts', [hex(upTo)])).flatMap((receipt) => receipt.logs);
    } else if (searchable && upTo - after <= LOG_WINDOW) {
      const query = { address: CONTRACT, topics: [BEAT_TOPIC], fromBlock: hex(after + 1), toBlock: hex(upTo) };
      logs = await rpc('eth_getLogs', [query], [0]).catch(() => { searchable = false; });
    }
    if (logs) {
      const ours = logs.filter(({ address, topics }) => address.toLowerCase() === CONTRACT.toLowerCase() && topics[0] === BEAT_TOPIC);
      if (await stop(ours.map(({ topics }) => decodeAddress(topics[1])))) break;
    } else {
      const middle = Math.floor((after + upTo) / 2);
      const total = await totalAt(middle);
      ranges.push({ after, upTo: middle, before, by: total }, { after: middle, upTo, before: total, by });
    }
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
