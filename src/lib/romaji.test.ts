import { describe, expect, it } from 'vitest';
import { ITEM_BY_CHAR, ITEMS, soundsAlike } from '../data/kana';
import { checkRomaji } from './romaji';
import { glyphFor } from './strokes';

const entry = (c: string) => ITEM_BY_CHAR.get(c)!.entry;

describe('checkRomaji', () => {
  it('accepts Hepburn and Kunrei spellings', () => {
    expect(checkRomaji(entry('し'), 'shi')).toBe(true);
    expect(checkRomaji(entry('し'), 'SI ')).toBe(true);
    expect(checkRomaji(entry('つ'), 'tu')).toBe(true);
    expect(checkRomaji(entry('ふ'), 'hu')).toBe(true);
    expect(checkRomaji(entry('を'), 'o')).toBe(true);
    expect(checkRomaji(entry('を'), 'wo')).toBe(true);
    expect(checkRomaji(entry('ん'), 'nn')).toBe(true);
    expect(checkRomaji(entry('しゃ'), 'sya')).toBe(true);
  });

  it('accepts full-width input and kana typed through an IME', () => {
    expect(checkRomaji(entry('か'), 'ｋａ')).toBe(true);
    expect(checkRomaji(entry('か'), 'か')).toBe(true);
    expect(checkRomaji(entry('か'), 'カ')).toBe(true);
  });

  it('rejects wrong answers', () => {
    expect(checkRomaji(entry('し'), 'tsu')).toBe(false);
    expect(checkRomaji(entry('か'), '')).toBe(false);
  });
});

describe('kana table', () => {
  it('has unique characters', () => {
    const chars = ITEMS.map((i) => i.char);
    expect(new Set(chars).size).toBe(chars.length);
  });

  it('has stroke data for every character it contains', () => {
    const missing = ITEMS.flatMap((i) => [...i.char]).filter((c) => !glyphFor(c));
    expect(missing).toEqual([]);
  });

  it('treats homophones as alike', () => {
    expect(soundsAlike(entry('じ'), entry('ぢ'))).toBe(true);
    expect(soundsAlike(entry('お'), entry('を'))).toBe(true);
    expect(soundsAlike(entry('チ'), entry('ティ'))).toBe(true);
    expect(soundsAlike(entry('か'), entry('が'))).toBe(false);
  });
});
