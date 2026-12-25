// Day streaks, kept on this device. Days follow the visitor's own clock.

import { STORE } from './config.js';
import { loadJson, save } from './storage.js';

function day(ago = 0) {
  const date = new Date();
  date.setDate(date.getDate() - ago);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

function read(address) {
  const data = loadJson(STORE.streak(address));
  return Array.isArray(data?.days) ? data : { days: [], streak: 0 };
}

/** A streak is alive until a whole day goes by without a beat. */
export function getStreak(address) {
  const { days, streak } = read(address);
  const last = days.at(-1);
  return { length: last === day() || last === day(1) ? streak : 0, today: last === day() };
}

export function keepStreak(address) {
  const data = read(address);
  if (data.days.includes(day())) return;
  data.streak = data.days.includes(day(1)) ? data.streak + 1 : 1;
  data.days = [...data.days.slice(-59), day()];
  save(STORE.streak(address), JSON.stringify(data));
}
