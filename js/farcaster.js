// Farcaster apps show us in an iframe or a native webview. Everyone else never downloads the SDK.

const embedded = window.parent !== window || Boolean(window.ReactNativeWebView);

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
}

/** Resolves to { sdk, user } inside a Farcaster app, and to null anywhere else. */
export const farcaster = (async () => {
  if (!embedded) return null;
  await loadScript('vendor/farcaster-miniapp-sdk-0.4.0.min.js');
  const { sdk } = window.miniapp;
  sdk.actions.ready().catch(() => {}); // takes the splash screen down
  if (!(await sdk.isInMiniApp(3000))) return null;
  return { sdk, user: (await sdk.context).user };
})().catch(() => null);

export async function buzz() {
  const host = await farcaster;
  host?.sdk.haptics.impactOccurred('heavy').catch(() => {});
}

export async function openLink(url) {
  const host = await farcaster;
  if (host) await host.sdk.actions.openUrl(url);
  else window.open(url, '_blank', 'noopener');
}

export async function cast(text, embed) {
  const host = await farcaster;
  if (host) await host.sdk.actions.composeCast({ text, embeds: [embed] });
  else window.open(`https://farcaster.xyz/~/compose?${new URLSearchParams([['text', text], ['embeds[]', embed]])}`, '_blank', 'noopener');
}
