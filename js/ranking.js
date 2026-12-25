// Turns one reading of the contract into a leaderboard. Shared by the page and the share cards.

const shorten = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
// Names are whatever people put onchain: drop line breaks, control and text-direction characters.
const tidy = (name = '') => name.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim();

/** What to call a player: the name they chose, else their Basename, else a shortened address. */
export const labelOf = ({ address, name }, basenames) => tidy(name) || tidy(basenames?.get(address)) || shorten(address);

/** A label in two parts, the second being the ending of a Basename or nothing. */
export function splitLabel(label) {
  const ending = '.base.eth';
  return label.endsWith(ending) && label !== ending ? [label.slice(0, -ending.length), ending] : [label, ''];
}

/**
 * Everyone with beats, most first. Equal counts share a rank, and among equals the reigning Alpha leads.
 * unlisted is how many beats belong to players we don't know about yet.
 */
export function standings({ total, alpha, players }, basenames) {
  const sorted = players.filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || (b.address === alpha) - (a.address === alpha) || (a.address < b.address ? -1 : 1));
  const ranked = sorted.map((player) => ({
    ...player,
    label: labelOf(player, basenames),
    rank: 1 + sorted.findIndex(({ count }) => count === player.count),
  }));
  return { total, ranked, unlisted: total - sorted.reduce((sum, { count }) => sum + count, 0) };
}
