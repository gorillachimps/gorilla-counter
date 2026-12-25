// Everything that is specific to Gorilla Counter lives here.

export const APP_NAME = 'Gorilla Counter';
export const APP_URL = 'https://gorilla-counter.vercel.app/';

export const CONTRACT = '0x90fc6B668293Bc2d9Ce78eC6E1c2d0d2c00EE668';
export const BUILDER_CODE = 'bc_5jexnr1x';

export const CHAIN_ID = '0x2105'; // Base mainnet, 8453
export const EXPLORER = 'https://basescan.org';
export const RPC_URLS = [
  'https://mainnet.base.org',
  'https://base-rpc.publicnode.com',
  'https://1rpc.io/base',
];

// Function selectors and the event topic of GorillaCounter.sol
export const FN = {
  total: '0x29275322', // chestBeats()
  countOf: '0xd8b7610a', // gorillaBeats(address)
  nameOf: '0xdff490f8', // gorillaNames(address)
  beat: '0x7859c895', // beatChest()
  alpha: '0x71c37d99', // alphaGorilla()
  setName: '0x0c216802', // setGorillaName(string)
};
export const BEAT_TOPIC = '0x0237bcb73d68d5b8b14d3e2512dd0a2c422b2177cb90241804e9e5436f50db95';

// Everyone who had beaten their chest by this block. Visitors only search the blocks after it, and share
// cards rank against it, so run `npm run roster` now and then to bring it up to date.
export const ROSTER = {
  block: 75187891, // 25 December 2026
  addresses: [
    '0x7584b2caf8070852f7887ee10d86f981dc128eec',
    '0x549063dd3380440e2c92c9709a49b616237c0e28',
    '0x9a25025f722305b4336ccd7e67995e691a12426e',
    '0x6bd7a2443bcf663a7fcbe1b36f219797ad63e96a',
    '0x8a03f8237fa235bf149613e5697a3273b0b8a3ac',
  ],
};

export const MILESTONES = [1, 10, 50, 100, 500, 1000];
export const NAME_BYTES = 32;

// localStorage keys. Changing one loses people's streaks, so don't.
export const STORE = {
  sound: 'gorilla_sound',
  roster: 'gorilla_index_v2',
  streak: (address) => `gorilla_streak_${address.toLowerCase()}`,
  prompted: 'gorilla_add_prompted',
  wallet: 'gorilla_wallet',
};
