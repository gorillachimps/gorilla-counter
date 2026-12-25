import { APP_URL, CONTRACT, EXPLORER, FN, MILESTONES, NAME_BYTES, STORE } from './config.js';
import { encodeString, utf8 } from './abi.js';
import { buzz, cast, farcaster, openLink } from './farcaster.js';
import { splitLabel } from './ranking.js';
import { flurry, raiseCurtain, setCount, thump } from './scene.js';
import { prime, soundOn, thud, toggleSound } from './sound.js';
import { load, save } from './storage.js';
import { getStreak, keepStreak } from './streak.js';
import { findNewcomers, refresh, troop } from './troop.js';
import { account, connect, coinbaseProvider, disconnect, isRejection, onAccount, reconnect, send, wallets } from './wallet.js';

const $ = (id) => document.getElementById(id);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

function make(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function icon(id, box) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', box);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `img/jungle.svg#${id}`);
  svg.append(use);
  return svg;
}

/** One line of feedback under the button, optionally with a link to the transaction. */
function say(text, hash) {
  const link = hash && make('a', { href: `${EXPLORER}/tx/${hash}`, target: '_blank', rel: 'noopener', textContent: 'See it on Basescan' });
  $('status').replaceChildren(text, ...(link ? [' ', link] : []));
}

// ---- Showing the troop -----------------------------------------------------------------------

/** Five to a bundle, the way people keep a tally. Past a hundred the number does the talking. */
function marks(count) {
  const shown = Math.min(count, 100);
  const bundles = Array.from({ length: Math.floor(shown / 5) }, () => icon('tally-5', '0 0 44 40'));
  if (shown % 5) bundles.push(icon(`tally-${shown % 5}`, '0 0 44 40'));
  const row = make('div', { className: 'marks' }, ...bundles);
  row.setAttribute('aria-hidden', 'true');
  return row;
}

function showTroop() {
  const { total, ranked } = troop;
  const count = total.toLocaleString('en-US');
  if (!beating) setCount(total);
  if ($('total').textContent !== count) $('total').textContent = count; // it is read out whenever it is written

  const [alpha] = ranked;
  $('alpha-now').replaceChildren(...(alpha ? ['Alpha: ', make('bdi', { textContent: alpha.label })] : ['No Alpha yet']));
  if (!ranked.length) $('sum').textContent = 'Nobody has beaten their chest yet. Go first.';
  else if (ranked.length === 1) $('sum').textContent = `One gorilla so far, with ${plural(total, 'beat')}.`;
  else $('sum').textContent = `${ranked.length.toLocaleString('en-US')} gorillas, ${plural(total, 'beat')} between them.`;

  $('rows').replaceChildren(...ranked.slice(0, 20).map((player) => {
    const [name, ending] = splitLabel(player.label);
    const who = make('span', { className: 'who', title: player.address },
      make('bdi', {}, name, make('small', { textContent: ending })));
    const letters = name.length + ending.length * 0.8 + (player.address === account?.address ? 5 : 0);
    who.style.setProperty('--letters', letters); // long names are set smaller
    const row = make('li', { className: 'row' },
      make('span', { className: 'pos', textContent: player.rank }),
      who,
      make('b', { textContent: player.count.toLocaleString('en-US') }),
      marks(player.count));
    row.classList.toggle('alpha', player === alpha);
    row.classList.toggle('me', player.address === account?.address);
    return row;
  }));
  showMe();
}

function standing(me) {
  if (!me?.rank) return 'Your first beat puts you on the board.';
  if (me === troop.ranked[0]) return 'You are the Alpha. Everyone else is catching up.';
  const above = troop.ranked.filter(({ count }) => count > me.count).at(-1);
  if (!above) return `Level with ${troop.ranked[0].label}. One more beat makes you the Alpha.`;
  return `${plural(above.count - me.count, 'beat')} behind ${above.label}.`;
}

let profile; // the Farcaster user, inside a Farcaster app
farcaster.then((host) => { profile = host?.user; });

function showMe() {
  const { me } = troop;
  const here = Boolean(account);
  const label = (me?.name ? me.label : profile?.displayName) || me?.label || `${account?.address.slice(0, 6)}…${account?.address.slice(-4)}`;
  const face = here && /^https:/.test(profile?.pfpUrl) ? [make('img', { src: profile.pfpUrl, alt: '' })] : [];
  $('account').replaceChildren(...face, here ? label : 'Connect wallet');
  $('you-connect').hidden = here;
  $('you-body').hidden = !here;
  if (!here) {
    $('you-sum').textContent = 'Connect a wallet to see your beats, name your gorilla and start a streak.';
    return;
  }
  const count = me?.count ?? 0;
  $('you-sum').textContent = me ? standing(me) : 'Looking you up…';
  $('mine').textContent = count.toLocaleString('en-US');
  $('rank').textContent = me?.rank ? `#${me.rank}` : '–';
  $('streak').textContent = getStreak(account.address).length;

  const next = MILESTONES.find((goal) => goal > count);
  $('bloom-note').textContent = next
    ? `The next flower opens at ${plural(next, 'beat')}. ${(next - count).toLocaleString('en-US')} to go.`
    : 'Every flower is open. Magnificent.';
  $('blooms').replaceChildren(...MILESTONES.map((goal) => {
    const bloom = make('li', { className: count >= goal ? 'open' : '' }, icon('lotus-head', '0 0 190 118'), goal.toLocaleString('en-US'));
    bloom.append(make('span', { className: 'vh', textContent: count >= goal ? ' beats, open' : ' beats, closed' }));
    return bloom;
  }));

  if (me && document.activeElement !== $('name')) $('name').placeholder = me.name || 'Big Steve';
  $('name-save').textContent = me?.name ? 'Rename' : 'Save name';
}

const update = () => refresh(account?.address, showTroop);

// ---- Beating ---------------------------------------------------------------------------------

let beating = false;

function busy(button, label) {
  button.dataset.label ??= button.textContent;
  button.setAttribute('aria-busy', String(Boolean(label)));
  button.textContent = label ?? button.dataset.label;
  if (!label) delete button.dataset.label;
}

/** Runs one transaction from button press to outcome. Resolves to true once it is confirmed. */
async function transact(button, data, words) {
  if (beating) return false;
  if (!account) {
    openWallets();
    return false;
  }
  beating = true;
  busy(button, 'Check your wallet');
  say('');
  try {
    const { ok, hash } = await send(data, (sentHash) => {
      busy(button, words.sent);
      say('On its way to Base.', sentHash);
    });
    if (ok) say(words.done, hash);
    else if (ok === null) say('Base is taking its time. It will show up here once it lands.', hash);
    else say('That transaction failed, so nothing changed.', hash);
    return ok === true;
  } catch (error) {
    say(isRejection(error) ? words.cancelled : `That didn't work: ${error?.shortMessage ?? error?.message ?? 'unknown error'}`);
    return false;
  } finally {
    beating = false;
    busy(button);
  }
}

$('beat').addEventListener('click', async () => {
  prime();
  const before = troop.total ?? 0;
  const landed = await transact($('beat'), FN.beat, {
    sent: 'Beating…',
    done: 'Beat counted.',
    cancelled: 'No beat this time.',
  });
  if (!landed) return;
  beating = true; // the count waits for the flurry
  keepStreak(account.address);
  for (let tries = 0; tries < 3 && troop.total <= before; tries++) { // another RPC node can be a block behind
    if (tries) await new Promise((resolve) => setTimeout(resolve, 1000));
    await refresh(account?.address, () => {}).catch(() => {});
  }
  for (let i = 0; i < 5; i++) thud(i === 4 ? 1 : 0.42 + i * 0.08, i * 0.125);
  buzz();
  troop.total = Math.max(troop.total, before + 1);
  await flurry(troop.total).catch(console.warn); // it counts, whatever becomes of the leaves
  beating = false;
  showTroop();
  offerToAdd();
});

$('thump').addEventListener('click', (event) => {
  const box = $('gorilla').getBoundingClientRect();
  const byHand = event.detail > 0; // keyboard clicks have no position
  thump(byHand ? { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height } : {});
  thud(0.55);
  if (!beating && !$('status').childElementCount) say('Good warm-up. Only the red button counts.');
});

/** Asks once, after a first beat, whether to keep the app in Farcaster. */
async function offerToAdd() {
  const host = await farcaster;
  if (!host || load(STORE.prompted)) return;
  save(STORE.prompted, '1');
  host.sdk.actions.addMiniApp().catch(() => {});
}

// ---- Naming ----------------------------------------------------------------------------------

const nameHelp = $('name-help').textContent;
$('name').addEventListener('input', () => {
  const size = utf8($('name').value.trim()).length;
  const over = size > NAME_BYTES;
  $('name-help').textContent = over ? `Too long by ${plural(size - NAME_BYTES, 'byte')}.` : nameHelp;
  $('name-help').classList.toggle('over', over);
  $('name').setAttribute('aria-invalid', String(over));
});

$('name-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('name').value.trim();
  if (!name || utf8(name).length > NAME_BYTES) {
    $('name').focus();
    return;
  }
  const saved = await transact($('name-save'), FN.setName + encodeString(name), {
    sent: 'Saving…',
    done: `The troop knows you as ${name}.`,
    cancelled: 'Name left as it was.',
  });
  if (!saved) return;
  $('name').value = '';
  update();
});

// ---- Wallets ---------------------------------------------------------------------------------

const dialog = $('wallets');
if (!('closedBy' in dialog)) dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

async function openWallets() {
  $('wallet-status').textContent = '';
  dialog.showModal();
  const list = await wallets();
  if (list.some(({ id }) => id === 'coinbase')) coinbaseProvider().catch(() => {}); // ready before the tap, or browsers block its window
  $('wallet-list').replaceChildren(...list.map((wallet) => {
    const text = make('span', {}, wallet.name, ...(wallet.hint ? [make('small', { textContent: wallet.hint })] : []));
    const button = make('button', { type: 'button' }, ...(wallet.icon ? [make('img', { src: wallet.icon, alt: '' })] : []), text);
    button.addEventListener('click', () => choose(wallet));
    return make('li', {}, button);
  }));
}

async function choose(wallet) {
  $('wallet-status').textContent = `Waiting for ${wallet.name}…`;
  try {
    await connect(wallet);
    dialog.close();
    say('Connected. Now beat your chest.');
  } catch (error) {
    $('wallet-status').textContent = isRejection(error) ? 'No wallet connected.' : `That didn't work: ${error?.message ?? 'unknown error'}`;
  }
}

$('you-connect').addEventListener('click', openWallets);
$('account').addEventListener('click', () => {
  if (!account) openWallets();
  else $('account-menu').showPopover();
});
$('copy-address').addEventListener('click', () => copy(account.address, $('copy-address')));
$('disconnect').addEventListener('click', () => {
  $('account-menu').hidePopover();
  disconnect();
  say('');
});

onAccount(() => {
  troop.me = undefined;
  if (troop.total !== null) showTroop();
  else showMe();
  update().catch(() => {});
});

// ---- The rest --------------------------------------------------------------------------------

async function copy(text, button) {
  const label = button.textContent;
  await navigator.clipboard.writeText(text);
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = label; }, 1500);
}
$('copy-contract').addEventListener('click', () => copy(CONTRACT, $('copy-contract')));

const showSound = (on) => $('sound').setAttribute('aria-pressed', String(on));
showSound(soundOn);
$('sound').addEventListener('click', () => {
  showSound(toggleSound());
  thud(0.4);
});

/** Connected players share /s/<address>, which unfurls as a card with their rank. */
const shareUrl = () => (account ? `${APP_URL}s/${account.address}` : APP_URL);
function boast() {
  const count = troop.me?.count;
  return count
    ? `I've beaten my chest ${plural(count, 'time')} on Gorilla Counter. Come and take my spot.`
    : 'Gorilla Counter: beat your chest onchain, become the Alpha.';
}
$('share-fc').addEventListener('click', () => cast(boast(), shareUrl()));
$('share-x').addEventListener('click', () => openLink(`https://x.com/intent/post?${new URLSearchParams({ text: boast(), url: shareUrl() })}`));

raiseCurtain();
reconnect().catch(() => {});

async function keepUp() {
  if (document.hidden || beating) return;
  try {
    await update();
    await findNewcomers(account?.address, showTroop);
  } catch {
    if (troop.total === null) $('sum').textContent = "Can't reach Base right now. Trying again shortly.";
  }
}
keepUp();
setInterval(keepUp, 30_000);
document.addEventListener('visibilitychange', keepUp);
