import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { getStreak, keepStreak } from '../js/streak.js';

const ME = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const KEY = `gorilla_streak_${ME.toLowerCase()}`;
const store = new Map();
globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };

const DAY = 86_400_000;
beforeEach(() => {
  store.clear();
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 2, 27, 23, 30) }); // two days before clocks change in Europe
});

test('grows once a day and survives a night, but not a missed day', () => {
  keepStreak(ME);
  keepStreak(ME);
  assert.deepEqual(getStreak(ME), { length: 1, today: true });
  mock.timers.tick(DAY);
  assert.deepEqual(getStreak(ME), { length: 1, today: false });
  keepStreak(ME);
  mock.timers.tick(DAY);
  keepStreak(ME);
  assert.equal(getStreak(ME).length, 3);
  mock.timers.tick(2 * DAY);
  assert.equal(getStreak(ME).length, 0);
  keepStreak(ME);
  assert.equal(getStreak(ME).length, 1);
});

test('streaks saved by earlier versions of the app carry on', () => {
  store.set(KEY, JSON.stringify({ days: ['2026-03-25', '2026-03-26'], streak: 12 }));
  assert.equal(getStreak(ME).length, 12);
  keepStreak(ME);
  assert.equal(getStreak(ME).length, 13);
});

test('damaged data starts afresh', () => {
  store.set(KEY, '{"days":');
  assert.equal(getStreak(ME).length, 0);
  store.set(KEY, '{"days":7}');
  assert.equal(getStreak(ME).length, 0);
});
