// Finds wallets, connects one, and sends calls with the builder code attached.

import { APP_NAME, APP_URL, BUILDER_CODE, CHAIN_ID, CONTRACT, EXPLORER, RPC_URLS, STORE } from './config.js';
import { attributionSuffix } from './abi.js';
import { settled } from './base.js';
import { farcaster, loadScript } from './farcaster.js';
import { load, save } from './storage.js';

const SUFFIX = attributionSuffix(BUILDER_CODE);

/** The connected wallet, or null: { id, address, provider, takesSuffix }, the last one a promise. */
export let account = null;

const watchers = new Set();
export const onAccount = (watcher) => watchers.add(watcher);
const announce = () => watchers.forEach((watcher) => watcher(account));

export const isRejection = (error) =>
  error?.code === 4001 || error?.code === 'ACTION_REJECTED' || /reject|denied|cancel/i.test(error?.message ?? '');

const soon = (promise, ms) => Promise.race([
  promise,
  new Promise((_, reject) => { setTimeout(() => reject(new Error('Timed out')), ms); }),
]);

// ---- Finding wallets -------------------------------------------------------------------------

const extensions = new Map(); // EIP-6963, keyed by reverse domain name
window.addEventListener('eip6963:announceProvider', ({ detail }) => {
  const { info, provider } = detail ?? {};
  if (!info?.rdns || !provider?.request) return;
  extensions.set(info.rdns, {
    id: info.rdns,
    name: String(info.name).slice(0, 40),
    icon: /^data:image\//.test(info.icon) ? info.icon : '',
    provider: async () => provider,
  });
});
window.dispatchEvent(new Event('eip6963:requestProvider'));

let coinbase; // loaded only when someone might use it
export const coinbaseProvider = () => (coinbase ??= loadScript('vendor/base-account-2.6.0.min.js')
  .then(() => window.createBaseAccountSDK({
    appName: APP_NAME,
    appLogoUrl: `${APP_URL}icon.png`,
    appChainIds: [Number(CHAIN_ID)],
    preference: { telemetry: false, attribution: { dataSuffix: `0x${SUFFIX}` } },
  }).getProvider())
  .catch((error) => { coinbase = undefined; throw error; }));

/** Everything this visitor could connect with, best guess first. */
export async function wallets() {
  const list = [];
  const host = await farcaster;
  if (host) {
    list.push({ id: 'farcaster', name: 'Farcaster wallet', provider: () => host.sdk.wallet.getEthereumProvider() });
  }
  list.push(...extensions.values());
  if (!extensions.size && !host && window.ethereum) {
    list.push({ id: 'injected', name: 'Browser wallet', provider: async () => window.ethereum });
  }
  list.push({ id: 'coinbase', name: 'Coinbase smart wallet', hint: 'Nothing to install, sign in with a passkey', provider: coinbaseProvider });
  return list;
}

// ---- Connecting ------------------------------------------------------------------------------

/** Smart wallets rewrap our call, which would bury a suffix, so some take it separately (EIP-5792). */
async function takesSuffix(provider, address) {
  try {
    const all = await soon(provider.request({ method: 'wallet_getCapabilities', params: [address, [CHAIN_ID]] }), 2500);
    return Object.entries(all ?? {}).some(([chain, can]) =>
      [0, Number(CHAIN_ID)].includes(Number(chain)) && can?.dataSuffix?.supported === true);
  } catch {
    return false;
  }
}

const listening = new WeakSet();
function listen(wallet, provider) {
  if (listening.has(provider)) return;
  listening.add(provider);
  const current = () => account?.provider === provider || (!account && load(STORE.wallet) === wallet.id);
  provider.on?.('accountsChanged', ([next]) => {
    if (!current()) return;
    if (next) set(wallet, provider, next);
    else leave(); // locked, or no longer shared with this site
  });
  // Extensions also say "disconnect" when their own network hiccups, so only the Coinbase SDK is taken at its word.
  if (wallet.id === 'coinbase') provider.on('disconnect', () => { if (current()) leave(); });
}

function set(wallet, provider, address) {
  account = { id: wallet.id, address: address.toLowerCase(), provider, takesSuffix: takesSuffix(provider, address) };
  save(STORE.wallet, wallet.id);
  announce();
  return account;
}

function leave() {
  account = null;
  announce();
}

async function use(wallet, method) {
  const provider = await wallet.provider();
  const [address] = (await provider.request({ method })) ?? [];
  if (!address) return null;
  listen(wallet, provider);
  return set(wallet, provider, address);
}

export async function connect(wallet) {
  const connected = await use(wallet, 'eth_requestAccounts');
  if (!connected) throw new Error('The wallet did not share an account.');
  return connected;
}

/** Picks up where the last visit left off, without opening anything. */
export async function reconnect() {
  const list = await wallets();
  if (list[0].id === 'farcaster') return use(list[0], 'eth_requestAccounts'); // the host already asked
  const wallet = list.find(({ id }) => id === load(STORE.wallet));
  return wallet ? use(wallet, 'eth_accounts') : null;
}

export function disconnect() {
  const { id, provider } = account ?? {};
  save(STORE.wallet, null);
  leave();
  if (id === 'coinbase') provider.disconnect();
}

// ---- Sending ---------------------------------------------------------------------------------

async function switchToBase(provider) {
  const onBase = async () => Number(await provider.request({ method: 'eth_chainId' })) === Number(CHAIN_ID);
  if (await onBase()) return;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_ID }] });
  } catch (error) {
    if (error?.code !== 4902 && error?.data?.originalError?.code !== 4902) throw error;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{
        chainId: CHAIN_ID,
        chainName: 'Base',
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
        rpcUrls: [RPC_URLS[0]],
        blockExplorerUrls: [EXPLORER],
      }],
    });
  }
  if (!(await onBase())) throw new Error('Switch your wallet to Base and try again.');
}

async function callsSettled(provider, id, timeout = 90_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const batch = await provider.request({ method: 'wallet_getCallsStatus', params: [id] }).catch(() => null);
    const hash = batch?.receipts?.at(-1)?.transactionHash;
    if (batch?.status === 'CONFIRMED' || (batch?.status >= 200 && batch.status < 300)) {
      return { ok: batch.receipts?.every(({ status }) => status === 'success' || Number(status) === 1) ?? true, hash };
    }
    if (batch?.status >= 400) return { ok: false, hash };
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { ok: null };
}

/**
 * Sends one call to the contract. onSent runs once the wallet has let go of it. Resolves to
 * { ok, hash }, where ok is true, false for a revert, or null if it is taking unusually long.
 */
export async function send(data, onSent = () => {}) {
  const { provider, address, takesSuffix: separately } = account;
  await switchToBase(provider);

  if (await separately) {
    const sent = await provider.request({
      method: 'wallet_sendCalls',
      params: [{
        version: '2.0.0',
        chainId: CHAIN_ID,
        from: address,
        atomicRequired: false,
        calls: [{ to: CONTRACT, data, value: '0x0' }],
        capabilities: { dataSuffix: { value: `0x${SUFFIX}`, optional: true } },
      }],
    });
    onSent();
    return callsSettled(provider, sent?.id ?? sent);
  }

  const hash = await provider.request({
    method: 'eth_sendTransaction',
    params: [{ from: address, to: CONTRACT, data: data + SUFFIX, value: '0x0' }],
  });
  onSent(hash);
  return { ok: await settled(hash), hash };
}
