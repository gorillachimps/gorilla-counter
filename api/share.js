// /s/<address>: a page that exists to be unfurled. People who open it go straight on to the app.

import { APP_NAME, APP_URL } from '../js/config.js';
import { addressFrom, beats, getPlayer } from './_player.js';

// Names come from the chain, so they are escaped before they touch markup.
const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function describe(player) {
  if (!player?.count) return ['Gorilla Counter - Beat Your Chest on Base', 'The gorilla with the most beats is the Alpha.'];
  const { name, count, rank, isAlpha } = player;
  if (isAlpha) return [`${name} is the Alpha`, `${beats(count)} on Gorilla Counter. Come and take their spot.`];
  return [rank ? `${name} is #${rank} on Gorilla Counter` : `${name} is on Gorilla Counter`, `${beats(count)} so far. Can you do better?`];
}

export async function GET(request) {
  const address = addressFrom(request);
  if (!address) return new Response(null, { status: 302, headers: { location: APP_URL } });

  const [title, description] = describe(await getPlayer(address).catch(() => null));
  const image = `${APP_URL}api/og?u=${address}`;
  const embed = (type) => escape(JSON.stringify({
    version: '1',
    imageUrl: `${image}&shape=embed`,
    button: {
      title: 'Beat your chest',
      action: { type, name: APP_NAME, url: APP_URL, splashImageUrl: `${APP_URL}icon.png`, splashBackgroundColor: '#cfe3da' },
    },
  }));

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${APP_URL}s/${address}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="fc:miniapp" content="${embed('launch_miniapp')}">
<meta name="fc:frame" content="${embed('launch_frame')}">
<meta name="base:app_id" content="69931a50e0d5d2cf831b5deb">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#cfe3da;color:#0a2a20;font:600 18px system-ui,sans-serif}a{color:inherit}</style>
</head>
<body>
<p><a href="${APP_URL}">Go to Gorilla Counter</a></p>
<script>location.replace(${JSON.stringify(APP_URL)});</script>
</body>
</html>`;

  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=86400' },
  });
}

export { GET as HEAD };
