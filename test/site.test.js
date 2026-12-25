// Things that only break once deployed: what link crawlers, Farcaster and browsers are handed.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { afterEach, mock, test } from 'node:test';
import { encodeString, word } from '../js/abi.js';
import { APP_URL, FN, ROSTER, RPC_URLS } from '../js/config.js';
import { GET as image } from '../api/og.js';
import { GET as page } from '../api/share.js';

const file = (path) => new URL(`../${path}`, import.meta.url);
const text = (path) => readFileSync(file(path), 'utf8');
const ALPHA = ROSTER.addresses[0];

/** An RPC that knows one player, whose name is up to them. */
function chain({ name, count = 15, total = 32 }) {
  const reply = (values) => `0x${word(32)}${word(values.length)}${(() => {
    let offset = values.length * 32;
    const tuples = values.map((hex) => word(1) + word(64) + word(hex.length / 2) + hex.padEnd(Math.ceil(hex.length / 64) * 64, '0'));
    return tuples.map((tuple) => { const at = word(offset); offset += tuple.length / 2; return at; }).join('') + tuples.join('');
  })()}`;
  mock.method(globalThis, 'fetch', async (url, { body } = {}) => {
    assert.ok(RPC_URLS.includes(String(url)), `unexpected request to ${url}`);
    const { data } = JSON.parse(body).params[0];
    const calls = Number(`0x${data.slice(74, 138)}`);
    const isScores = data.includes(FN.total.slice(2));
    const values = Array.from({ length: calls }, () => word(0));
    if (isScores) {
      values[0] = word(total);
      values[1] = word(ALPHA);
      values[2] = word(count);
      values[3] = encodeString(name);
    }
    return Response.json({ result: reply(values) });
  });
}
afterEach(() => mock.restoreAll());
const ask = (handler, address) => handler(new Request(`https://example.test/?u=${address}`));

test('a shared link describes the player and never trusts their name', async () => {
  chain({ name: '"><script>x</script>' });
  const html = await (await ask(page, ALPHA)).text();
  assert.ok(!html.includes('<script>x'));
  assert.match(html, /&#60;script&#62;x&#60;\/script&#62; is the Alpha/);
  const embed = JSON.parse(html.match(/name="fc:miniapp" content="([^"]*)"/)[1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)));
  assert.equal(embed.imageUrl, `${APP_URL}api/og?u=${ALPHA}&shape=embed`);
  assert.equal(embed.button.action.type, 'launch_miniapp');
  assert.ok(embed.button.title.length <= 32);
});

test('the picture is a PNG, 1200 x 630 for link previews and 3:2 for Farcaster', async () => {
  chain({ name: 'Monta' });
  for (const [query, size] of [[ALPHA, [1200, 630]], [`${ALPHA}&shape=embed`, [1200, 800]]]) {
    const response = await ask(image, query);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const png = Buffer.from(await response.arrayBuffer());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], size);
  }
});

test('bad addresses and outages still end somewhere sensible', async (t) => {
  t.mock.method(console, 'error', () => {});
  mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.equal((await ask(page, 'nonsense')).headers.get('location'), APP_URL);
  assert.equal((await ask(image, ALPHA)).headers.get('location'), `${APP_URL}og-image.jpg`);
  assert.match(await (await ask(page, ALPHA)).text(), /<title>Gorilla Counter/);
});

test('the Farcaster manifest keeps to its limits and points at files that exist', () => {
  const { miniapp, accountAssociation } = JSON.parse(text('.well-known/farcaster.json'));
  assert.equal(JSON.parse(Buffer.from(accountAssociation.payload, 'base64url')).domain, new URL(APP_URL).hostname);
  const limits = { name: 32, subtitle: 30, tagline: 30, ogTitle: 30, description: 170, ogDescription: 100 };
  for (const [key, most] of Object.entries(limits)) assert.ok(miniapp[key].length <= most, `${key} is too long`);
  assert.ok(miniapp.tags.length <= 5 && miniapp.screenshotUrls.length <= 3);
  for (const url of [miniapp.iconUrl, miniapp.splashImageUrl, miniapp.heroImageUrl, miniapp.ogImageUrl, ...miniapp.screenshotUrls]) {
    assert.ok(url.startsWith(APP_URL) && existsSync(file(url.slice(APP_URL.length))), url);
  }
});

test('the embed in the page has a 3:2 picture', () => {
  const embed = JSON.parse(text('index.html').match(/name="fc:miniapp" content='([^']*)'/)[1]);
  const jpeg = readFileSync(file(embed.imageUrl.slice(APP_URL.length)));
  let at = 2; // step over the segments before the one with the size in it
  while (![0xc0, 0xc2].includes(jpeg[at + 1])) at += 2 + jpeg.readUInt16BE(at + 2);
  assert.equal(jpeg.readUInt16BE(at + 7) / jpeg.readUInt16BE(at + 5), 3 / 2);
});

test('everything the page refers to is in the repo, and nothing comes from a CDN', () => {
  const html = text('index.html');
  const local = [...html.matchAll(/(?:src|href|srcset)="([^"#]+)/g)].map(([, path]) => path).filter((path) => !path.startsWith('http'));
  for (const path of new Set(local)) assert.ok(existsSync(file(path)), path);
  assert.ok(!/<script[^>]+src="http/.test(html));
  assert.ok(![...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+>/g)].some(([tag]) => tag.includes('http')));
  const sprite = text('img/jungle.svg');
  for (const [, id] of html.matchAll(/jungle\.svg#([\w-]+)/g)) assert.ok(sprite.includes(`id="${id}"`), id);
});

test('vendored SDKs are the published files', () => {
  const notes = text('vendor/README.md');
  for (const name of readdirSync(file('vendor')).filter((entry) => entry.endsWith('.js'))) {
    const hash = createHash('sha256').update(readFileSync(file(`vendor/${name}`))).digest('hex');
    assert.ok(notes.includes(name) && notes.includes(hash), name);
    assert.ok(text('js/wallet.js').includes(name) || text('js/farcaster.js').includes(name), `${name} is not used`);
  }
});
