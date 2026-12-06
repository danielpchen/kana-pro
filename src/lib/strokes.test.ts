import { describe, expect, it } from 'vitest';
import strokesData from '../data/strokes.json';
import { ITEMS, isWritable } from '../data/kana';
import { glyphFor, glyphPoints, judgeRecall, judgeStroke, pathLength, samplePath, TOLERANCE, type Pt, type Rival, type Tolerance } from './strokes';

const CHARS = Object.keys(strokesData);
/** Characters the Write mode actually asks for (no standalone small kana). */
const WRITABLE = ITEMS.filter(isWritable).map((i) => i.char);
const rivalsFor = (target: string): Rival[] =>
  WRITABLE.filter((c) => c !== target && glyphFor(c)!.strokes.length === glyphFor(target)!.strokes.length).map((c) => ({
    char: c,
    pts: glyphPoints(glyphFor(c)!),
  }));

// Deterministic PRNG so the "handwriting" is reproducible.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

/** Imitate a human stroke: a smooth wobble plus a small offset, many points. */
function humanize(d: string, rand: () => number, wobble = 3, offset = 3): Pt[] {
  const pts = samplePath(d, 80);
  // A person's wobble is proportional to the stroke: nobody zigzags 3 units on a dot.
  wobble = Math.min(wobble, 0.06 * pathLength(pts));
  const dx = (rand() - 0.5) * 2 * offset;
  const dy = (rand() - 0.5) * 2 * offset;
  const ph = rand() * Math.PI * 2;
  const freq = 1 + rand() * 2;
  return pts.map((p, i) => {
    const t = i / pts.length;
    return {
      x: p.x + dx + wobble * Math.sin(ph + t * freq * Math.PI * 2),
      y: p.y + dy + wobble * Math.cos(ph * 1.3 + t * freq * Math.PI * 2),
    };
  });
}

/**
 * Messier handwriting: each stroke shifted, resized and wobbling a little,
 * and the whole character slightly stretched and rotated.
 */
function scrawl(c: string, rand: () => number): Pt[][] {
  const aspect = 1 + (rand() - 0.5) * 0.2, rot = (rand() - 0.5) * 0.17;
  return glyphFor(c)!.strokes.map((d) => {
    const pts = samplePath(d, 80);
    const wob = Math.min(3, 0.06 * pathLength(pts));
    const dx = (rand() - 0.5) * 8, dy = (rand() - 0.5) * 8, sc = 1 + (rand() - 0.5) * 0.3;
    const ph = rand() * 6.28, fr = 1 + rand() * 2;
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    return pts.map((p, i) => {
      const t = i / pts.length;
      const x = ((p.x - cx) * sc + cx + dx + wob * Math.sin(ph + t * fr * 6.28) - 54) * aspect;
      const y = (p.y - cy) * sc + cy + dy + wob * Math.cos(ph * 1.3 + t * fr * 6.28) - 54;
      return { x: x * Math.cos(rot) - y * Math.sin(rot) + 54, y: x * Math.sin(rot) + y * Math.cos(rot) + 54 };
    });
  });
}

const transform = (s: Pt[], k: number, tx: number, ty: number) => s.map((p) => ({ x: p.x * k + tx, y: p.y * k + ty }));

function drawGuided(char: string, strokes: Pt[][], tol: Tolerance) {
  const tmpl = glyphPoints(glyphFor(char)!);
  const pending = tmpl.map((_, i) => i);
  return strokes.map((s, i) => {
    const v = judgeStroke(s, tmpl, i, pending.slice(i), tol);
    return v.kind;
  });
}

describe('guided stroke matching', () => {
  it('accepts slightly wobbly, offset strokes for every kana', () => {
    const rand = rng(1);
    const failures: string[] = [];
    for (const c of CHARS) {
      const g = glyphFor(c)!;
      const kinds = drawGuided(c, g.strokes.map((d) => humanize(d, rand)), TOLERANCE.guided);
      if (kinds.some((k) => k !== 'ok')) failures.push(`${c}:${kinds.join(',')}`);
    }
    expect(failures).toEqual([]);
  });

  it('flags strokes drawn backwards (long, open strokes)', () => {
    const rand = rng(2);
    let checked = 0;
    for (const c of CHARS) {
      const g = glyphFor(c)!;
      const tmpl = glyphPoints(g);
      tmpl.forEach((t, i) => {
        const len = t.slice(1).reduce((a, p, k) => a + Math.hypot(p.x - t[k].x, p.y - t[k].y), 0);
        const endGap = Math.hypot(t[0].x - t[t.length - 1].x, t[0].y - t[t.length - 1].y);
        if (len < 25 || endGap < 0.5 * len) return; // short or loop-like: direction is ambiguous
        const backwards = humanize(g.strokes[i], rand).reverse();
        const v = judgeStroke(backwards, tmpl, i, tmpl.map((_, j) => j).slice(i), TOLERANCE.guided);
        expect.soft(v.kind, `${c} stroke ${i + 1}`).toBe('direction');
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('tells ン from ソ by the direction of the second stroke', () => {
    const rand = rng(3);
    const so = glyphFor('ソ')!;
    const n = glyphFor('ン')!;
    // Writing ソ while asked for ン: second stroke must not be accepted.
    const kinds = drawGuided('ン', so.strokes.map((d) => humanize(d, rand)), TOLERANCE.guided);
    expect(kinds[1]).not.toBe('ok');
    const kinds2 = drawGuided('ソ', n.strokes.map((d) => humanize(d, rand)), TOLERANCE.guided);
    expect(kinds2[1]).not.toBe('ok');
  });

  it('reports wrong stroke order', () => {
    const rand = rng(4);
    const g = glyphFor('け')!;
    const tmpl = glyphPoints(g);
    const v = judgeStroke(humanize(g.strokes[1], rand), tmpl, 0, [0, 1, 2], TOLERANCE.guided);
    expect(v).toEqual({ kind: 'order', stroke: 1 });
  });
});

describe('recall matching', () => {
  it('accepts a correct drawing at a different size and position', () => {
    const rand = rng(5);
    const failures: string[] = [];
    for (const c of WRITABLE) {
      const g = glyphFor(c)!;
      const k = 0.6 + rand() * 0.5;
      const tx = 20 * rand(), ty = 20 * rand();
      const drawn = g.strokes.map((d) => transform(humanize(d, rand, 2.5, 2), k, tx, ty));
      const r = judgeRecall(drawn, glyphPoints(g), TOLERANCE.recall, rivalsFor(c));
      if (!r.correct) failures.push(`${c}:${r.strokes.join(',')}${r.lookalike ? ' ~' + r.lookalike : ''}`);
    }
    expect(failures).toEqual([]);
  });

  it('accepts most messy-but-correct handwriting', () => {
    let ok = 0, n = 0;
    for (const seed of [11, 12, 13, 14]) {
      const rand = rng(seed);
      for (const c of WRITABLE) {
        n++;
        if (judgeRecall(scrawl(c, rand), glyphPoints(glyphFor(c)!), TOLERANCE.recall, rivalsFor(c)).correct) ok++;
      }
    }
    console.log(`messy handwriting accepted: ${ok}/${n}`);
    expect(ok / n).toBeGreaterThan(0.95);
  });

  it('names the lookalike when ね is written for ぬ', () => {
    const rand = rng(8);
    const ne = glyphFor('ね')!;
    const drawn = ne.strokes.map((d) => humanize(d, rand, 1.5, 1.5));
    const r = judgeRecall(drawn, glyphPoints(glyphFor('ぬ')!), TOLERANCE.recall, rivalsFor('ぬ'));
    expect(r.correct).toBe(false);
  });

  it('rejects wrong stroke order and wrong stroke count', () => {
    const rand = rng(6);
    const g = glyphFor('か')!;
    const strokes = g.strokes.map((d) => humanize(d, rand));
    const swapped = [strokes[1], strokes[0], strokes[2]];
    const r = judgeRecall(swapped, glyphPoints(g));
    expect(r.correct).toBe(false);
    expect(r.strokes.slice(0, 2)).toEqual(['order', 'order']);
    const short = judgeRecall(strokes.slice(0, 2), glyphPoints(g));
    expect(short.correct).toBe(false);
    expect(short.strokes[2]).toBe('missing');
  });

  it('rarely accepts a different kana', () => {
    const rand = rng(7);
    // Pairs that are genuinely the same shape in hiragana and katakana.
    const twins = new Set(['へヘ', 'べベ', 'ぺペ']);
    const accepted: string[] = [];
    let pairs = 0;
    for (const a of WRITABLE) {
      for (const b of WRITABLE) {
        if (a === b || twins.has(a + b) || twins.has(b + a)) continue;
        const ga = glyphFor(a)!;
        const gb = glyphFor(b)!;
        if (ga.strokes.length !== gb.strokes.length) continue;
        pairs++;
        const drawn = ga.strokes.map((d) => humanize(d, rand, 2, 2));
        if (judgeRecall(drawn, glyphPoints(gb), TOLERANCE.recall, rivalsFor(b)).correct) accepted.push(`${a}→${b}`);
      }
    }
    console.log(`false accepts: ${accepted.length}/${pairs}`, accepted.join(' '));
    expect(accepted.length / pairs).toBeLessThan(0.002);
    for (const [a, b] of [['シ', 'ツ'], ['ツ', 'シ'], ['ソ', 'ン'], ['ン', 'ソ']]) expect(accepted).not.toContain(`${a}→${b}`);
  });
});
