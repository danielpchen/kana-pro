import { ITEMS, isWritable } from '../data/kana';

/** Hiragana/katakana pairs drawn identically: neither counts as a mistake for the other. */
const TWINS = [['へ', 'ヘ'], ['べ', 'ベ'], ['ぺ', 'ペ']];
const twinOf = new Map(TWINS.flatMap(([a, b]) => [[a, b], [b, a]]));

let all: string[] | null = null;

/** Every other writable kana, as candidates for "this looks more like…". */
export function rivalsFor(char: string): string[] {
  all ??= ITEMS.filter(isWritable).map((it) => it.char);
  return all.filter((c) => c !== char && c !== twinOf.get(char));
}
