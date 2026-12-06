// Downloads KanjiVG stroke data for every single-character kana the app uses
// and writes it to src/data/strokes.json.
//
// KanjiVG (https://kanjivg.tagaini.net/) is © Ulrich Apel and contributors,
// licensed CC BY-SA 3.0. The generated strokes.json is an adaptation of it and
// is distributed under the same licence.
//
// Usage: node scripts/build-strokes.mjs

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/data/strokes.json');
const BASE = 'https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/';

// Hiragana U+3041–U+3096 and katakana U+30A1–U+30FA (minus a few we never
// write: small ゎ/ヮ, ゐゑヰヱ archaic forms are still harmless to include).
const chars = [];
for (let c = 0x3041; c <= 0x3096; c++) chars.push(c);
for (let c = 0x30a1; c <= 0x30fa; c++) chars.push(c);

const hex = (c) => c.toString(16).padStart(5, '0');

async function fetchOne(code) {
  const url = `${BASE}${hex(code)}.svg`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const svg = await res.text();
  const id = hex(code);

  // Stroke paths: <path id="kvg:03042-s1" ... d="..."/>
  const strokes = [];
  const pathRe = /<path\s+[^>]*?id="kvg:[0-9a-f]+-s(\d+)"[^>]*?\sd="([^"]+)"/g;
  for (const m of svg.matchAll(pathRe)) strokes.push({ n: Number(m[1]), d: m[2].trim() });
  // Some files put d before id; catch those too.
  const pathRe2 = /<path\s+[^>]*?\sd="([^"]+)"[^>]*?id="kvg:[0-9a-f]+-s(\d+)"/g;
  for (const m of svg.matchAll(pathRe2)) {
    if (!strokes.some((s) => s.n === Number(m[2]))) strokes.push({ n: Number(m[2]), d: m[1].trim() });
  }
  strokes.sort((a, b) => a.n - b.n);

  // Stroke number label positions: <text transform="matrix(1 0 0 1 x y)">n</text>
  const labels = [];
  const textRe = /<text transform="matrix\(1 0 0 1 ([\d.]+) ([\d.]+)\)">(\d+)<\/text>/g;
  for (const m of svg.matchAll(textRe)) labels.push({ n: Number(m[3]), x: Number(m[1]), y: Number(m[2]) });
  labels.sort((a, b) => a.n - b.n);

  if (!strokes.length) {
    console.warn(`no strokes parsed for ${id}`);
    return null;
  }
  return {
    char: String.fromCodePoint(code),
    strokes: strokes.map((s) => s.d),
    labels: labels.map((l) => [l.x, l.y]),
  };
}

const result = {};
const queue = [...chars];
const missing = [];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const code = queue.shift();
      const r = await fetchOne(code);
      if (r) result[r.char] = { strokes: r.strokes, labels: r.labels };
      else missing.push(String.fromCodePoint(code));
    }
  }),
);

const sorted = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.codePointAt(0) - b.codePointAt(0)));
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(sorted) + '\n');
console.log(`wrote ${Object.keys(sorted).length} characters to ${out}`);
if (missing.length) console.log(`missing: ${missing.join(' ')}`);
