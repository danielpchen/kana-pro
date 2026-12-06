import type { KanaEntry } from '../data/kana';

/** Lowercase, fold full-width letters (from a Japanese IME) to ASCII, drop spaces. */
export function normalizeAnswer(input: string): string {
  return input.normalize('NFKC').toLowerCase().replace(/[\s.\-]/g, '').replace(/’/g, "'");
}

/**
 * Accepts any listed romaji spelling. Also accepts the kana itself in either
 * script, for phones whose keyboard converts romaji to kana as you type.
 */
export function checkRomaji(entry: KanaEntry, input: string): boolean {
  const s = normalizeAnswer(input);
  if (!s) return false;
  if (entry.romaji.includes(s)) return true;
  return s === entry.hira || s === entry.kata;
}
