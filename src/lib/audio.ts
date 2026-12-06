// Pronunciation via the browser's built-in Japanese text-to-speech.
//
// We always speak the katakana form: a lone hiragana は or へ can be read as
// the particles "wa" / "e" by some engines, but ハ / ヘ are read as written.
//
// To swap in recorded audio later, change speak() to play `audio/<kana>.mp3`
// and keep the same signature.

import { ITEM_BY_CHAR } from '../data/kana';

let jaVoice: SpeechSynthesisVoice | null = null;
let ready = false;
const listeners = new Set<() => void>();

function pickVoice() {
  if (typeof speechSynthesis === 'undefined') return;
  const voices = speechSynthesis.getVoices();
  const ja = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'));
  // Prefer local voices (work offline), then anything Japanese.
  jaVoice = ja.find((v) => v.localService) ?? ja[0] ?? null;
  ready = voices.length > 0;
  listeners.forEach((l) => l());
}

if (typeof speechSynthesis !== 'undefined') {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export const canSpeak = () => jaVoice !== null;
export const voicesLoaded = () => ready;

export function onVoicesChanged(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function speak(char: string) {
  if (!jaVoice) return;
  const item = ITEM_BY_CHAR.get(char);
  const text = item?.entry.kata ?? char;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = jaVoice;
  u.lang = 'ja-JP';
  u.rate = 0.8;
  speechSynthesis.speak(u);
}
