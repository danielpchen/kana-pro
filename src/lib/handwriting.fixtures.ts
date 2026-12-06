// Synthetic handwriting for tests: KanjiVG strokes distorted the way a finger
// on a phone distorts them. Not imported by the app.

import { glyphFor, markOf, pathLength, samplePath, type Pt } from './strokes';

/** Deterministic PRNG so failures are reproducible. */
export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

export interface Messiness {
  /** Overall distortion; 1 ≈ careful finger writing, 1.5 ≈ hurried. */
  amt: number;
  /** Chance each stroke is drawn backwards. */
  reverse?: number;
  /** Shuffle stroke order. */
  shuffle?: boolean;
  /** Chance each stroke is joined to the next one without lifting. */
  join?: number;
  /** Per-stroke shape changes (shear, bowing), as people's curves differ from the textbook's; 1 ≈ noticeable. */
  bend?: number;
  /** Where the whole kana lands on the pad: scale and offset, as a non-aligned writer would. */
  place?: { k: number; dx: number; dy: number };
}

/**
 * Each stroke shifted, resized and wobbling; the whole kana stretched and
 * rotated a little; optionally strokes reversed, reordered or joined.
 */
export function scrawl(char: string, rand: () => number, m: Messiness): Pt[][] {
  const a = m.amt;
  const aspect = 1 + (rand() - 0.5) * 0.3 * a;
  const rot = (rand() - 0.5) * 0.25 * a;
  let strokes = glyphFor(char)!.strokes.map((d) => {
    let pts = samplePath(d, 80);
    if (m.bend) pts = bendStroke(pts, rand, m.bend);
    const wob = Math.min(3 * a, 0.08 * pathLength(pts));
    const dx = (rand() - 0.5) * 10 * a, dy = (rand() - 0.5) * 10 * a;
    const sc = 1 + (rand() - 0.5) * 0.4 * a;
    const ph = rand() * 6.28, fr = 1 + rand() * 2;
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let out = pts.map((p, i) => {
      const t = i / pts.length;
      const x = ((p.x - cx) * sc + cx + dx + wob * Math.sin(ph + t * fr * 6.28) - 54) * aspect;
      const y = (p.y - cy) * sc + cy + dy + wob * Math.cos(ph * 1.3 + t * fr * 6.28) - 54;
      return { x: x * Math.cos(rot) - y * Math.sin(rot) + 54, y: x * Math.sin(rot) + y * Math.cos(rot) + 54 };
    });
    if (m.reverse && rand() < m.reverse) out = out.reverse();
    return out;
  });
  // People lift the pen for ゛/゜, so marks are never joined to other strokes.
  const nMark = { none: 0, dakuten: 2, handakuten: 1 }[markOf(char)];
  const marks = strokes.slice(strokes.length - nMark);
  strokes = strokes.slice(0, strokes.length - nMark);
  if (m.join) {
    const joined: Pt[][] = [];
    for (const s of strokes) {
      if (joined.length && rand() < m.join) joined[joined.length - 1] = [...joined[joined.length - 1], ...s];
      else joined.push(s);
    }
    strokes = joined;
  }
  strokes = [...strokes, ...marks];
  if (m.shuffle) strokes = shuffleArr(strokes, rand);
  if (m.place) {
    const { k, dx, dy } = m.place;
    strokes = strokes.map((s) => s.map((p) => ({ x: (p.x - 54) * k + 54 + dx, y: (p.y - 54) * k + 54 + dy })));
  }
  return strokes;
}

function shuffleArr<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shear a stroke a little and bow it sideways, keeping its centre. */
function bendStroke(pts: Pt[], rand: () => number, b: number): Pt[] {
  const len = pathLength(pts);
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const sh = (rand() - 0.5) * 0.5 * b, sv = (rand() - 0.5) * 0.5 * b;
  const bow = (rand() - 0.5) * 0.16 * b * len;
  return pts.map((p, i) => {
    const t = i / (pts.length - 1);
    const a = pts[Math.max(i - 1, 0)], c = pts[Math.min(i + 1, pts.length - 1)];
    const dx = c.x - a.x, dy = c.y - a.y, n = Math.hypot(dx, dy) || 1;
    const off = bow * Math.sin(Math.PI * t);
    const x = p.x - cx, y = p.y - cy;
    return { x: cx + x + sh * y + (-dy / n) * off, y: cy + y + sv * x + (dx / n) * off };
  });
}
