// localStorage that shrugs. Browsers can block it inside another site's frame, which is how Farcaster shows us.

export function load(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* nothing is lost but convenience */ }
}

export function loadJson(key) {
  try {
    return JSON.parse(load(key));
  } catch {
    return null;
  }
}
