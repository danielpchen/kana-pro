import { ITEMS, ITEM_BY_CHAR, isWritable } from '../data/kana';

/** Hiragana/katakana pairs drawn identically: neither counts as a mistake for the other. */
const TWINS = [['へ', 'ヘ'], ['べ', 'ベ'], ['ぺ', 'ペ']];
const twinOf = new Map(TWINS.flatMap(([a, b]) => [[a, b], [b, a]]));

let all: typeof ITEMS | null = null;

/**
 * The kana a drawing of `char` could realistically be mistaken for: every
 * other writable kana in the same script (ぬ for ね), plus the same sound in
 * the other script (オ for お). Unrelated kana from the other script (ロ for
 * お) aren't mistakes people make, and would only make the check stricter.
 */
export function rivalsFor(char: string): string[] {
  all ??= ITEMS.filter(isWritable);
  const item = ITEM_BY_CHAR.get(char);
  if (!item) return [];
  const counterpart = item.entry[item.script === 'hira' ? 'kata' : 'hira'];
  return all
    .filter((it) => it.char !== char && it.char !== twinOf.get(char) && (it.script === item.script || it.char === counterpart))
    .map((it) => it.char);
}
