// What the share routes need to know about one player. Reads the same contract calls as the page.

import { APP_URL, ROSTER } from '../js/config.js';
import { lookUpBasenames, readPlayers } from '../js/base.js';
import { labelOf, standings } from '../js/ranking.js';

/** The address in ?u=, or null. */
export function addressFrom(request) {
  const value = new URL(request.url, APP_URL).searchParams.get('u') ?? '';
  return /^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : null;
}

/** { name, count, rank, of, isAlpha }, with rank null when we can't be sure of it. */
export async function getPlayer(address) {
  const addresses = [...new Set([...ROSTER.addresses, address])];
  const [snapshot, basenames] = await Promise.all([readPlayers(addresses), lookUpBasenames(addresses).catch(() => null)]);
  const { ranked, unlisted } = standings(snapshot, basenames);
  const me = snapshot.players.find((player) => player.address === address);
  // Searching the event log would take too long here. If the beats we can't place could belong
  // to someone ahead of this player, leave the rank out rather than get it wrong.
  const certain = me.count > 0 && unlisted <= me.count;
  return {
    name: labelOf(me, basenames),
    count: me.count,
    rank: certain ? ranked.find((player) => player.address === address).rank : null,
    of: unlisted === 0 ? ranked.length : null,
    isAlpha: me.count > 0 && snapshot.alpha === address,
  };
}

export const beats = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'beat' : 'beats'}`;
