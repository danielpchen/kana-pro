// Leitner-style spaced repetition, tracked separately for reading and writing.
// Box 0 = new/forgotten … box 5 = solid. A right answer moves the card up one
// box; a wrong one sends it back to box 0. Each box has a wait before the card
// is "due" again.

import { load, remove, save } from './storage';

export type SrsMode = 'read' | 'write';

export interface Rec {
  box: number;
  due: number;
  seen: number;
  right: number;
}

type Store = Record<string, Rec>;

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
export const INTERVALS = [0, 10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY];
export const MAX_BOX = INTERVALS.length - 1;
/** Box at which a kana counts as "learned" in progress summaries. */
export const LEARNED_BOX = 3;

const KEY = 'srs';
let store: Store = load<Store>(KEY, {});
const listeners = new Set<() => void>();

const k = (mode: SrsMode, char: string) => `${mode}:${char}`;

export function getRec(mode: SrsMode, char: string): Rec | undefined {
  return store[k(mode, char)];
}

export function getBox(mode: SrsMode, char: string): number {
  return store[k(mode, char)]?.box ?? 0;
}

export function grade(mode: SrsMode, char: string, correct: boolean, now = Date.now()) {
  const prev = store[k(mode, char)] ?? { box: 0, due: 0, seen: 0, right: 0 };
  const box = correct ? Math.min(prev.box + 1, MAX_BOX) : 0;
  store = {
    ...store,
    [k(mode, char)]: { box, due: now + INTERVALS[box], seen: prev.seen + 1, right: prev.right + (correct ? 1 : 0) },
  };
  save(KEY, store);
  listeners.forEach((l) => l());
}

export function resetAll() {
  store = {};
  remove(KEY);
  listeners.forEach((l) => l());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const snapshot = () => store;

/**
 * Picks up to n characters for a session: due cards first, then the least
 * known, with ties broken randomly. The result is shuffled.
 */
export function pickSession(mode: SrsMode, chars: string[], n: number, now = Date.now(), rand = Math.random): string[] {
  const scored = chars.map((c) => {
    const r = store[k(mode, c)];
    const due = !r || r.due <= now ? 0 : 1;
    return { c, key: due * 100 + (r?.box ?? 0) + rand() };
  });
  scored.sort((a, b) => a.key - b.key);
  // n <= 0: every character in the pool.
  return shuffle((n > 0 ? scored.slice(0, n) : scored).map((s) => s.c), rand);
}

export function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
