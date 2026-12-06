import { confusablesOf, ITEMS, soundsAlike, type Item, type Script } from '../data/kana';
import { shuffle } from './srs';

/**
 * Multiple-choice options in `script`, including `answer`. Distractors never
 * sound like the answer (so じ and ぢ never appear together), have the same
 * length (no lone single kana among yōon), and lean towards look-alikes and
 * the kana the learner is currently studying.
 */
export function pickOptions(
  answer: Item,
  pool: Item[],
  { n = 4, distinct = (i: Item) => i.char, rand = Math.random }: { n?: number; distinct?: (i: Item) => string; rand?: () => number } = {},
): Item[] {
  const len = [...answer.char].length;
  const candidates = ITEMS.filter(
    (i) => i.script === answer.script && i.char !== answer.char && [...i.char].length === len && !soundsAlike(i.entry, answer.entry),
  );
  const poolChars = new Set(pool.map((p) => p.char));
  const look = new Set(confusablesOf(answer.char));
  const ordered = [
    ...shuffle(candidates.filter((i) => look.has(i.char)), rand).slice(0, 2),
    ...shuffle(candidates.filter((i) => poolChars.has(i.char)), rand),
    ...shuffle(candidates.filter((i) => i.row.category === answer.row.category), rand),
    ...shuffle(candidates, rand),
  ];
  const seen = new Set([distinct(answer)]);
  const picks: Item[] = [];
  for (const c of ordered) {
    if (picks.length >= n - 1) break;
    const key = distinct(c);
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(c);
  }
  return shuffle([answer, ...picks], rand);
}

export const otherScript = (s: Script): Script => (s === 'hira' ? 'kata' : 'hira');
