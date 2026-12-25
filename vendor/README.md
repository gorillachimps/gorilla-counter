# Vendored SDKs

Copied byte for byte from npm, so the page never runs code from a third-party CDN. Both load on demand: the
Farcaster SDK only inside a Farcaster app, the Coinbase one only when someone opens the wallet list.

| File | From | SHA-256 | Licence |
| --- | --- | --- | --- |
| `base-account-2.6.0.min.js` | [`@base-org/account@2.6.0`](https://www.npmjs.com/package/@base-org/account/v/2.6.0), `dist/base-account.min.js` | `efca68f8f99e74fbef4fd54e700e67bdb8564480da804c21608e672cb70754ea` | [Apache-2.0](base-account.LICENSE) |
| `farcaster-miniapp-sdk-0.4.0.min.js` | [`@farcaster/miniapp-sdk@0.4.0`](https://www.npmjs.com/package/@farcaster/miniapp-sdk/v/0.4.0), `dist/index.min.js` | `034c3b807a812c5a400da5a791870ab28a84e69ca08ee8e695ced556cea221e5` | [MIT](farcaster-miniapp-sdk.LICENSE) |

To update one, download the package, copy the file under its new version number, then change the path in
`js/wallet.js` or `js/farcaster.js` and the hash above. `npm test` checks the hashes.
