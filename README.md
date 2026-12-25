# Gorilla Counter

Beat your chest on Base. Every beat is one transaction, the contract keeps count, and the gorilla with the most beats is the Alpha.

**Play:** [gorilla-counter.vercel.app](https://gorilla-counter.vercel.app/), or the [GitHub Pages mirror](https://gorillachimps.github.io/gorilla-counter/)<br>
**Contract:** [`0x90fc6B668293Bc2d9Ce78eC6E1c2d0d2c00EE668`](https://basescan.org/address/0x90fc6B668293Bc2d9Ce78eC6E1c2d0d2c00EE668#code) on Base

![A silverback gorilla in front of a red sun, five tally strokes painted on its chest](og-image.jpg)

## What's in it

- The troop's total is painted on the gorilla's chest and rolls over when a beat lands. Thump the chest itself to practise for free.
- A leaderboard of every player, by the name they saved onchain, their Basename, or their address.
- Day streaks, kept on your device, and six flowers that open at 1, 10, 50, 100, 500 and 1,000 beats.
- Any browser wallet, the Coinbase smart wallet (nothing to install), and the built-in wallet inside Farcaster apps.
- Shared links unfurl with your own count on the chest.
- Works with a keyboard and a screen reader, respects reduced motion, and has no tracking or cookies.

## How it works

There is no framework, no build step and no CDN: `index.html`, one stylesheet, and ES modules in `js/`.

| File | What it does |
| --- | --- |
| `config.js` | Contract, builder code, RPCs, the player roster |
| `app.js` | The page itself |
| `scene.js` | The WebGL photo: breathing, ripples, the painted count |
| `base.js` | Reads from Base through Multicall3, falling back across three public RPCs |
| `wallet.js` | Finds wallets (EIP-6963), connects, sends |
| `farcaster.js` | Farcaster Mini App features, loaded only inside a Farcaster app |
| `troop.js`, `ranking.js` | Who plays, and in what order |
| `abi.js` | The few ABI shapes needed, Keccak-256, namehash |

`api/` holds two Vercel functions: `/s/<address>` is the page behind a shared link and `/api/og` draws its picture.

**Finding players.** The contract has no list of players, only a total. The page starts from the roster in `config.js` and goes looking only when the known beats don't add up to that total. Base makes five blocks a second, too many to read them all, so it halves the time since the roster again and again, dropping every half in which the total didn't change. The work depends on how many beats are new, not on how old the roster is. `npm run roster` brings it up to date.

**Attribution.** Every transaction carries the builder code `bc_5jexnr1x` as an [ERC-8021](https://www.erc8021.com/) suffix. Wallets that support the EIP-5792 `dataSuffix` capability attach it themselves; for the rest it is appended to the call data.

## Working on it

Serve the folder with anything, for example:

```sh
python3 -m http.server 8000
```

Run the tests with Node 22 or newer:

```sh
npm install
npm test
```

Pushing to `main` deploys to Vercel and to GitHub Pages.

## The contract

[`GorillaCounter.sol`](GorillaCounter.sol), compiled with Solidity `0.8.31+commit.fd3a2265`, optimizer off, EVM version `osaka`, and verified on [Sourcify](https://sourcify.dev/#/lookup/0x90fc6B668293Bc2d9Ce78eC6E1c2d0d2c00EE668).

```solidity
function beatChest() external;
function setGorillaName(string calldata name) external; // 1 to 32 bytes
function getGorillaStats(address gorilla) external view returns (uint256 beats, string memory name, bool isAlpha);
```

## Licence

[MIT](LICENSE). The fonts, Gasoek One and Familjen Grotesk, are under the SIL Open Font License. The SDKs in [`vendor/`](vendor/README.md) keep their own licences.
