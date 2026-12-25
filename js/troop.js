// Who plays and how they rank. The contract keeps no list of players, but it does keep a total, so we start
// from a known roster and only search the event log when its beats no longer add up to that total.

import { ROSTER, STORE } from './config.js';
import { lookUpBasenames, readPlayers, scanForPlayers } from './base.js';
import { labelOf, standings } from './ranking.js';
import { loadJson, save } from './storage.js';

const isAddress = (value) => /^0x[0-9a-f]{40}$/.test(value);
const remembered = loadJson(STORE.roster)?.addrs;
const roster = new Set([...ROSTER.addresses, ...(Array.isArray(remembered) ? remembered.filter(isAddress) : [])]);
let searchedUpTo = ROSTER.block;
const basenames = new Map();

/** total: every beat ever. ranked: players with beats. me: the connected player, once known. */
export const troop = { total: null, ranked: [], unlisted: 0, me: undefined };

function apply(snapshot, me) {
  Object.assign(troop, standings(snapshot, basenames));
  const own = snapshot.players.find(({ address }) => address === me);
  troop.me = own && (troop.ranked.find(({ address }) => address === me) ?? { ...own, label: labelOf(own, basenames) });
}

/** Reads everyone's beats and calls changed(), then again if new Basenames come in. */
export async function refresh(me, changed) {
  const addresses = [...new Set([...roster, ...(me ? [me] : [])])];
  const snapshot = await readPlayers(addresses);
  apply(snapshot, me);
  changed();

  const unknown = addresses.filter((address) => !basenames.has(address));
  if (!unknown.length) return;
  const found = await lookUpBasenames(unknown).catch(() => []); // a missing name can wait for the next round
  found.forEach((name, address) => basenames.set(address, name));
  apply(snapshot, me);
  changed();
}

/** Looks for players missing from the roster, refreshing whenever some turn up. */
export async function findNewcomers(me, changed) {
  if (troop.unlisted <= 0) return;
  searchedUpTo = await scanForPlayers({
    since: searchedUpTo,
    async stop(addresses) {
      const before = roster.size;
      addresses.forEach((address) => roster.add(address));
      if (roster.size === before) return false;
      await refresh(me, changed);
      return troop.unlisted <= 0;
    },
  });
  save(STORE.roster, JSON.stringify({ block: ROSTER.block, addrs: [...roster] }));
}
