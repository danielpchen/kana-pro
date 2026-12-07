import { describe, expect, it } from 'vitest';
import { ITEMS, isWritable } from '../data/kana';
import {
  decideRecall,
  fitTo,
  glyphFor,
  glyphPoints,
  judgeRecall,
  judgeStroke,
  markOf,
  measureRecall,
  pathLength,
  samplePath,
  RECALL,
  TOLERANCE,
  type Pt,
} from './strokes';
import { rivalsFor } from './rivals';
import { rng, scrawl, type Messiness } from './handwriting.fixtures';
import { USER_SAMPLES, USER_WRONG } from './user-samples.fixtures';
import STROKE_DATA from '../data/strokes.json';

/** Characters the Write mode asks for (no standalone small kana). */
const WRITABLE = ITEMS.filter(isWritable).map((i) => i.char);
const HANDAKUTEN = [...'ぱぴぷぺぽパピプペポ'];

const CAREFUL: Messiness = { amt: 1, reverse: 0.5, shuffle: true, join: 0.25 };
const HURRIED: Messiness = { amt: 1.5, reverse: 0.5, shuffle: true, join: 0.25 };

/** A ゜ drawn as a circle around the template's, starting anywhere and going either way. */
function circle(tmpl: Pt[], startAngle: number, clockwise: boolean): Pt[] {
  const cx = tmpl.reduce((s, p) => s + p.x, 0) / tmpl.length;
  const cy = tmpl.reduce((s, p) => s + p.y, 0) / tmpl.length;
  const r = Math.max(...tmpl.map((p) => Math.hypot(p.x - cx, p.y - cy)));
  return Array.from({ length: 40 }, (_, i) => {
    const a = startAngle + (clockwise ? 1 : -1) * (i / 39) * 2 * Math.PI;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}

/** Write a kana stroke by stroke in guided mode; returns the strokes left unmatched. */
function writeGuided(char: string, strokes: Pt[][]) {
  const tmpl = glyphPoints(glyphFor(char)!);
  const pending = tmpl.map((_, i) => i);
  const rejected: number[] = [];
  strokes.forEach((s, i) => {
    const j = judgeStroke(s, tmpl, pending, TOLERANCE.guided);
    if (j === null) rejected.push(i);
    else pending.splice(pending.indexOf(j), 1);
  });
  return { rejected, pending };
}

describe('guided: one stroke at a time, any order or direction', () => {
  it('accepts every kana written in a random order with strokes reversed', () => {
    const rand = rng(1);
    const failures: string[] = [];
    for (const c of WRITABLE) {
      // Guided mode is one stroke per template stroke, so no joining here.
      const { rejected, pending } = writeGuided(c, scrawl(c, rand, { amt: 0.8, reverse: 0.5, shuffle: true }));
      if (rejected.length || pending.length) failures.push(c);
    }
    expect(failures).toEqual([]);
  });

  it('accepts a ゜ drawn clockwise or anticlockwise from any starting point', () => {
    for (const c of HANDAKUTEN) {
      const tmpl = glyphPoints(glyphFor(c)!);
      const ring = tmpl[tmpl.length - 1];
      for (const start of [0, 1.5, 3, 4.5])
        for (const cw of [true, false]) {
          const j = judgeStroke(circle(ring, start, cw), tmpl, [tmpl.length - 1], TOLERANCE.guided);
          expect(j, `${c} start ${start} ${cw ? 'cw' : 'ccw'}`).toBe(tmpl.length - 1);
        }
    }
  });

  it('matches the stroke that was drawn, not the next one in textbook order', () => {
    const tmpl = glyphPoints(glyphFor('け')!);
    expect(judgeStroke(samplePath(glyphFor('け')!.strokes[2], 60), tmpl, [0, 1, 2], TOLERANCE.guided)).toBe(2);
  });

  it('rejects a long stroke turned sideways', () => {
    let tried = 0, accepted = 0;
    for (const c of WRITABLE) {
      const tmpl = glyphPoints(glyphFor(c)!);
      tmpl.forEach((s, i) => {
        // Long open strokes only: a ゜ circle looks the same turned.
        if (pathLength(s) < 30 || Math.hypot(s[0].x - s.at(-1)!.x, s[0].y - s.at(-1)!.y) < 0.35 * pathLength(s)) return;
        const cx = s.reduce((a, p) => a + p.x, 0) / s.length, cy = s.reduce((a, p) => a + p.y, 0) / s.length;
        tried++;
        const turned = s.map((p) => ({ x: cx - (p.y - cy), y: cy + (p.x - cx) }));
        // Only against the stroke it came from: it may legitimately fit another one (に, け).
        if (judgeStroke(turned, tmpl, [i], TOLERANCE.guided) !== null) accepted++;
      });
    }
    console.log(`sideways strokes accepted: ${accepted}/${tried}`);
    expect(accepted / tried).toBeLessThan(0.07);
  });
});

describe('from memory: is it recognisable?', () => {
  const acceptance = (m: Messiness, seed: number) => {
    const rand = rng(seed);
    const rejected = WRITABLE.filter((c) => !judgeRecall(scrawl(c, rand, m), c, rivalsFor(c)).correct);
    return { rate: 1 - rejected.length / WRITABLE.length, rejected };
  };

  it('accepts careful handwriting in any stroke order, direction or joined', () => {
    const { rejected } = acceptance(CAREFUL, 3);
    expect(rejected).toEqual([]);
  }, 120_000);

  it('accepts most hurried handwriting', () => {
    const { rate, rejected } = acceptance(HURRIED, 3);
    console.log(`hurried handwriting accepted: ${(rate * 100).toFixed(1)}%; rejected ${rejected.join(' ')}`);
    expect(rate).toBeGreaterThan(0.92);
  }, 120_000);

  it('accepts a kana written anywhere on the pad at any size', () => {
    const rand = rng(5);
    const rejected = WRITABLE.filter((c) => {
      const place = { k: 0.55 + rand() * 0.55, dx: (rand() - 0.5) * 30, dy: (rand() - 0.5) * 30 };
      return !judgeRecall(scrawl(c, rand, { amt: 0.6, place }), c, rivalsFor(c)).correct;
    });
    expect(rejected).toEqual([]);
  }, 120_000);

  it('accepts small, off-centre writing (finger wobble is larger relative to a small kana)', () => {
    const rand = rng(4);
    const rejected = WRITABLE.filter((c) => {
      const k = 0.35 + rand() * 0.35;
      const place = { k, dx: (rand() - 0.5) * 109 * (1 - k), dy: (rand() - 0.5) * 109 * (1 - k) };
      return !judgeRecall(scrawl(c, rand, { ...CAREFUL, amt: 1 / Math.sqrt(k), place }), c, rivalsFor(c)).correct;
    });
    console.log(`small writing rejected: ${rejected.join(' ')}`);
    expect(rejected.length / WRITABLE.length).toBeLessThan(0.05);
  }, 120_000);

  it('accepts a ゛ written as two quick dots', () => {
    const rand = rng(9);
    for (const c of [...'がばだぐゲズ']) {
      const strokes = scrawl(c, rand, { amt: 0.5 });
      const ticks = strokes.splice(-2, 2);
      const dots = ticks.map((t) => [t[Math.floor(t.length / 2)]]);
      const r = judgeRecall([...strokes, ...dots], c, rivalsFor(c));
      expect(r.correct, `${c}: ${r.reason}`).toBe(true);
    }
  });

  it('notices a forgotten stroke', () => {
    const rand = rng(78);
    const accepted: string[] = [];
    let n = 0;
    for (const c of WRITABLE) {
      const nBase = glyphFor(c)!.strokes.length - { none: 0, dakuten: 2, handakuten: 1 }[markOf(c)];
      if (nBase < 2) continue;
      const full = scrawl(c, rand, { amt: 0.8 });
      const drop = Math.floor(rand() * nBase);
      n++;
      if (judgeRecall(full.filter((_, i) => i !== drop), c, rivalsFor(c)).correct) accepted.push(c);
    }
    console.log(`forgotten stroke accepted: ${accepted.length}/${n} ${accepted.join('')}`);
    expect(accepted.length / n).toBeLessThan(0.05);
  }, 120_000);

  it('accepts a ゜ drawn either way round', () => {
    const rand = rng(6);
    for (const c of HANDAKUTEN) {
      const strokes = scrawl(c, rand, { amt: 0.6 });
      const tmpl = glyphPoints(glyphFor(c)!);
      for (const cw of [true, false]) {
        strokes[strokes.length - 1] = circle(tmpl[tmpl.length - 1], rand() * 6.28, cw);
        const r = judgeRecall(strokes, c, rivalsFor(c));
        expect(r.correct, `${c} ${cw ? 'clockwise' : 'anticlockwise'}: ${r.reason}`).toBe(true);
      }
    }
  });

  it('rejects the wrong ゛/゜, or a missing one', () => {
    const rand = rng(7);
    const cases: [drawn: string, asked: string][] = [
      ['ぱ', 'ば'], ['ば', 'ぱ'], ['は', 'ば'], ['ば', 'は'], ['か', 'が'], ['が', 'か'], ['く', 'ぐ'], ['ハ', 'パ'], ['ヘ', 'ぺ'],
    ];
    for (const [drawn, asked] of cases) {
      const r = judgeRecall(scrawl(drawn, rand, { amt: 0.6 }), asked, rivalsFor(asked));
      expect(r.correct, `${drawn} for ${asked}`).toBe(false);
      expect(r.reason, `${drawn} for ${asked}`).toBe('mark');
    }
    // へ and ヘ are drawn identically, so either is fine for the other.
    expect(judgeRecall(scrawl('ベ', rand, { amt: 0.6 }), 'べ', rivalsFor('べ')).correct).toBe(true);
  });

  it('rejects a kana with a stroke left out', () => {
    const strokes = scrawl('か', rng(8), { amt: 0.6 });
    const r = judgeRecall(strokes.slice(0, 2), 'か', rivalsFor('か'));
    expect(r.correct).toBe(false);
    expect(r.reason).toBe('missing');
    expect(r.uncovered).toEqual([2]);
  });

  it('almost never accepts a different kana', () => {
    // Pairs people could actually confuse: same script, or the same sound in the other script (see rivals.ts).
    const rand = rng(77);
    const accepted: string[] = [];
    let pairs = 0;
    for (const a of WRITABLE) {
      const d = scrawl(a, rand, { amt: 0.6 });
      // The drawing's fit to every kana, computed once and reused for every target.
      const fits = new Map(WRITABLE.map((r) => [r, fitTo(d, r)]));
      for (const b of rivalsFor(a)) {
        pairs++;
        // Cheap checks first; the full comparison only for drawings that pass them.
        if (!decideRecall(measureRecall(d, b, [], RECALL, fits), b).correct) continue;
        if (decideRecall(measureRecall(d, b, rivalsFor(b), RECALL, fits), b).correct) accepted.push(`${a}→${b}`);
      }
    }
    console.log(`different kana accepted: ${accepted.length}/${pairs}`, accepted.join(' '));
    expect(accepted.length / pairs).toBeLessThan(0.001);
    const mustReject = ['シ→ツ', 'ツ→シ', 'ソ→ン', 'ン→ソ', 'ぬ→ね', 'ね→ぬ', 'ほ→は', 'ぼ→ば', 'タ→ク', 'ク→タ', 'め→ぬ', 'わ→れ', 'ね→れ', 'お→オ', 'つ→う'];
    expect(accepted.filter((p) => mustReject.includes(p))).toEqual([]);
  }, 180_000);

  it('accepts writing whose strokes are bent or sheared a little', () => {
    const rand = rng(12);
    const rejected = WRITABLE.filter((c) => !judgeRecall(scrawl(c, rand, { amt: 0.8, bend: 1, reverse: 0.5, shuffle: true }), c, rivalsFor(c)).correct);
    console.log(`bent writing rejected: ${rejected.join(' ')}`);
    expect(rejected.length / WRITABLE.length).toBeLessThan(0.05);
  }, 120_000);

  it('accepts a ゛/゜ written higher or further out than usual', () => {
    const rand = rng(11);
    for (const c of [...'でがぶぱづ'])
      for (const [dx, dy] of [[0, -12], [8, -18], [15, -10]]) {
        const s = scrawl(c, rand, { amt: 0.8 });
        const n = markOf(c) === 'handakuten' ? 1 : 2;
        const d = s.map((st, j) => (j >= s.length - n ? st.map((p) => ({ x: p.x + dx, y: p.y + dy })) : st));
        const r = judgeRecall(d, c, rivalsFor(c));
        expect(r.correct, `${c} mark moved ${dx},${dy}: ${r.reason}`).toBe(true);
      }
  }, 120_000);

  it('accepts real writing that was once wrongly rejected', () => {
    for (const { char, strokes } of USER_SAMPLES) {
      const r = judgeRecall(strokes, char, rivalsFor(char));
      expect(r.correct, `${char}: ${r.reason}`).toBe(true);
    }
  });

  it('does not take セ for せ, or ゼ for ぜ', () => {
    const rand = rng(3);
    for (const [drawn, asked] of [['セ', 'せ'], ['ゼ', 'ぜ']]) {
      let accepted = 0;
      for (let k = 0; k < 100; k++)
        if (judgeRecall(scrawl(drawn, rand, { amt: 1, reverse: 0.5, shuffle: true }), asked, rivalsFor(asked)).correct) accepted++;
      expect(accepted, `${drawn} accepted as ${asked}`).toBeLessThan(3);
    }
  }, 120_000);

  it('does not take せ for セ, or ぜ for ゼ', () => {
    const rand = rng(5);
    // ㄝ has せ's build (two downstrokes crossing the horizontal), written straight and square.
    const ye = { strokes: ['M15,46L95,42', 'M71,20L71,64', 'M36,22L36,83L92,83'], labels: [] };
    (STROKE_DATA as Record<string, unknown>)['ㄝ'] = ye;
    try {
      for (const [drawn, asked] of [['せ', 'セ'], ['ぜ', 'ゼ'], ['ㄝ', 'セ']]) {
        let accepted = 0;
        for (let k = 0; k < 100; k++)
          if (judgeRecall(scrawl(drawn, rand, { amt: 1, reverse: 0.5, shuffle: true }), asked, rivalsFor(asked)).correct) accepted++;
        expect(accepted, `${drawn} accepted as ${asked}`).toBeLessThan(drawn === 'ㄝ' ? 10 : 3);
      }
    } finally {
      delete (STROKE_DATA as Record<string, unknown>)['ㄝ'];
    }
  }, 120_000);

  it('rejects real writing of a different kana that was once wrongly accepted', () => {
    for (const { char, drawn, strokes } of USER_WRONG) {
      const r = judgeRecall(strokes, char, rivalsFor(char));
      expect(r.correct, `${drawn} accepted as ${char}`).toBe(false);
    }
  });
});
