// The picture on a shared link: the player's own count, painted on the gorilla's chest. Link previews are
// 1200 x 630; Farcaster asks for 3:2, which is ?shape=embed.

import { readFile } from 'node:fs/promises';
import { ImageResponse } from '@vercel/og';
import { APP_URL } from '../js/config.js';
import { addressFrom, getPlayer } from './_player.js';

let assets; // read once, then kept while the function stays warm
const loadAssets = () => (assets ??= Promise.all([
  readFile(new URL('./_card/jungle.jpg', import.meta.url)),
  readFile(new URL('./_card/brushwork.png', import.meta.url)), // gaps between the bristles
  readFile(new URL('./_card/gasoek-one.woff', import.meta.url)),
  readFile(new URL('./_card/familjen-grotesk-bold.woff', import.meta.url)),
]));
const inline = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`;

const WIDTH = 1200;
const TALL = 800; // the height of jungle.jpg; link previews leave off some sky
const CHEST = { left: 778, top: 592, width: 297, height: 153 }; // where jungle.jpg leaves room for the number

// Plain objects in the shape Satori expects, so there is no need for React.
const element = (type, props, ...children) => ({ type, props: { ...props, children: children.length > 1 ? children : children[0] } });
const div = (style, ...children) => element('div', { style: { display: 'flex', ...style } }, ...children);

function card({ name, count, rank, of, isAlpha }, height, jungle, brushwork) {
  const lift = height - TALL;
  const chest = { ...CHEST, top: CHEST.top + lift };
  const number = count.toLocaleString('en-US');
  const ems = [...number].reduce((sum, digit) => sum + (digit === ',' ? 0.29 : 0.72), 0);
  let place = 'Yet to beat their chest';
  if (isAlpha) place = 'The Alpha';
  else if (rank) place = of ? `#${rank} of ${of} gorillas` : `#${rank} in the troop`;
  else if (count) place = 'One of the troop';

  return div({ width: '100%', height: '100%', color: '#0a2a20', fontFamily: 'Familjen Grotesk' },
    element('img', { src: inline('jpeg', jungle), width: WIDTH, height: TALL, style: { position: 'absolute', left: 0, top: lift } }),
    div({ position: 'absolute', ...chest, alignItems: 'center', justifyContent: 'center' },
      div({ fontFamily: 'Gasoek One', fontSize: Math.min(160, 262 / ems), color: '#f0432a', lineHeight: 1 }, number)),
    element('img', { src: inline('png', brushwork), width: chest.width, height: chest.height, style: { position: 'absolute', left: chest.left, top: chest.top } }),
    div({ position: 'absolute', left: 64, top: 64, bottom: 72, width: 570, flexDirection: 'column', justifyContent: 'space-between' },
      div({ flexDirection: 'column' },
        div({ fontSize: name.length > 18 ? 62 : 88, lineHeight: 1.04, letterSpacing: '-0.02em', maxHeight: 280, overflow: 'hidden', wordBreak: 'break-word' }, name),
        div({ marginTop: 18, fontSize: 44, lineHeight: 1.2 }, place)),
      div({ fontFamily: 'Gasoek One', fontSize: 40, lineHeight: 1 }, 'Gorilla Counter')));
}

export async function GET(request) {
  try {
    const address = addressFrom(request);
    if (!address) throw new Error('No such address');
    const [player, [jungle, brushwork, gasoek, familjen]] = await Promise.all([getPlayer(address), loadAssets()]);
    const height = new URL(request.url).searchParams.get('shape') === 'embed' ? TALL : 630;
    const image = new ImageResponse(card(player, height, jungle, brushwork), {
      width: WIDTH,
      height,
      fonts: [
        { name: 'Familjen Grotesk', data: familjen, weight: 700 },
        { name: 'Gasoek One', data: gasoek, weight: 400 },
      ],
    });
    // Drawn before we answer, so that a failure still ends in a picture.
    return new Response(await image.arrayBuffer(), {
      headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=86400' },
    });
  } catch (error) {
    console.error(error);
    return new Response(null, { status: 302, headers: { location: `${APP_URL}og-image.jpg`, 'cache-control': 'no-store' } });
  }
}

export { GET as HEAD }; // crawlers check the picture before they fetch it
