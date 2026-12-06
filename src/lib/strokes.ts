// Stroke geometry and handwriting checks.
//
// We never need open-ended handwriting recognition: the app knows which kana
// the learner is supposed to write. So each drawn stroke is compared with the
// matching KanjiVG template stroke (109×109 coordinate space):
//
//   1. Both strokes are resampled to N evenly spaced points.
//   2. fwd = mean distance between corresponding points.
//      rev = the same with the drawn stroke reversed.
//   3. fwd small            → right stroke, right direction.
//      rev small, fwd large → right stroke, drawn backwards (ソ vs ン).
//      matches another not-yet-written stroke instead → wrong stroke order.
//
// Guided/trace modes compare in absolute coordinates (the grid gives the frame).
// Recall mode first scales and centres the whole drawing onto the template.

import { svgPathProperties } from 'svg-path-properties';
import strokesData from '../data/strokes.json';

export interface Pt {
  x: number;
  y: number;
}

export interface Glyph {
  strokes: string[];
  labels: [number, number][];
}

const GLYPHS = strokesData as unknown as Record<string, Glyph>;
export const VIEW = 109;
export const N = 32;

export const glyphFor = (char: string): Glyph | undefined => GLYPHS[char];

const sampleCache = new Map<string, Pt[]>();

/** Points evenly spaced along an SVG path. */
export function samplePath(d: string, n = N): Pt[] {
  const key = `${n}|${d}`;
  const hit = sampleCache.get(key);
  if (hit) return hit;
  const p = new svgPathProperties(d);
  const len = p.getTotalLength();
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const { x, y } = p.getPointAtLength((len * i) / (n - 1));
    pts.push({ x, y });
  }
  sampleCache.set(key, pts);
  return pts;
}

export const glyphPoints = (glyph: Glyph): Pt[][] => glyph.strokes.map((d) => samplePath(d));

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function pathLength(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/** Resample a polyline to n points evenly spaced by arc length. */
export function resample(pts: Pt[], n = N): Pt[] {
  if (pts.length === 0) return [];
  const total = pathLength(pts);
  if (pts.length === 1 || total === 0) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const step = total / (n - 1);
  const out: Pt[] = [{ ...pts[0] }];
  let acc = 0;
  let prev = pts[0];
  let i = 1;
  while (i < pts.length && out.length < n) {
    const cur = pts[i];
    const seg = dist(prev, cur);
    if (acc + seg >= step && seg > 0) {
      const t = (step - acc) / seg;
      const q = { x: prev.x + t * (cur.x - prev.x), y: prev.y + t * (cur.y - prev.y) };
      out.push(q);
      prev = q;
      acc = 0;
    } else {
      acc += seg;
      prev = cur;
      i++;
    }
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out;
}

function meanDist(a: Pt[], b: Pt[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += dist(a[i], b[i]);
  return s / a.length;
}

export interface Metrics {
  /** Mean point distance, drawn in the same direction as the template. */
  fwd: number;
  /** Mean point distance with the drawn stroke reversed. */
  rev: number;
  /** The same two, after scaling each stroke to unit size: pure shape. */
  shape: number;
  shapeRev: number;
  lenRatio: number;
}

/** Centre a stroke on its centroid and scale its larger side to 1. */
function normalizeShape(pts: Pt[]): Pt[] {
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1e-6);
  return pts.map((p) => ({ x: (p.x - cx) / size, y: (p.y - cy) / size }));
}

export function compare(user: Pt[], tmpl: Pt[]): Metrics {
  const u = resample(user, tmpl.length);
  const ur = [...u].reverse();
  const nt = normalizeShape(tmpl);
  return {
    fwd: meanDist(u, tmpl),
    rev: meanDist(ur, tmpl),
    shape: meanDist(normalizeShape(u), nt),
    shapeRev: meanDist(normalizeShape(ur), nt),
    lenRatio: pathLength(user) / Math.max(pathLength(tmpl), 1e-6),
  };
}

const isShort = (tmpl: Pt[]) => pathLength(tmpl) < 16;
/** Closed-ish strokes (the ゜ circle) can reasonably be drawn either way round. */
const isLoop = (tmpl: Pt[]) => dist(tmpl[0], tmpl[tmpl.length - 1]) < 0.3 * pathLength(tmpl);

export interface Tolerance {
  /** Max mean point distance, in 109-unit grid coordinates. */
  pos: number;
  /** Max mean point distance after scaling each stroke to unit size. */
  shape: number;
  /** Allowed range of drawn length ÷ template length. */
  lenMin: number;
  lenMax: number;
}

export const TOLERANCE: Record<'trace' | 'guided' | 'recall', Tolerance> = {
  // Tuned in strokes.test.ts against synthetic handwriting: recall keeps ~98%
  // of correct drawings while accepting ~0.2% of other kana, before rivals.
  trace: { pos: 15, shape: 0.2, lenMin: 0.4, lenMax: 2.5 },
  guided: { pos: 20, shape: 0.22, lenMin: 0.4, lenMax: 2.5 },
  recall: { pos: 12, shape: 0.2, lenMin: 0.6, lenMax: 1.7 },
};

export type Fit = 'ok' | 'direction' | 'none';

/**
 * How a drawn stroke fits one template stroke. Tiny strokes (dakuten ticks)
 * skip the shape and length tests, since scaling them up mostly magnifies jitter.
 */
export function fit(user: Pt[], tmpl: Pt[], tol: Tolerance): { fit: Fit; score: number } {
  const m = compare(user, tmpl);
  const short = isShort(tmpl);
  if (!short && (m.lenRatio < tol.lenMin || m.lenRatio > tol.lenMax)) return { fit: 'none', score: Infinity };
  const fwdOk = m.fwd < tol.pos && (short || m.shape < tol.shape);
  const revOk = m.rev < tol.pos && (short || m.shapeRev < tol.shape);
  if (isLoop(tmpl)) {
    if (fwdOk || revOk) return { fit: 'ok', score: Math.min(m.fwd, m.rev) };
  } else {
    if (fwdOk && m.fwd <= m.rev) return { fit: 'ok', score: m.fwd };
    if (revOk && m.rev < m.fwd) return { fit: 'direction', score: m.rev };
  }
  return { fit: 'none', score: Math.min(m.fwd, m.rev) };
}

/** Too small to be a deliberate stroke (a tap or a slip). */
export const isTap = (user: Pt[]) => pathLength(user) < 2.5;

export type StrokeVerdict =
  | { kind: 'ok' }
  | { kind: 'direction' }
  | { kind: 'order'; stroke: number }
  | { kind: 'miss' };

/**
 * Guided / trace: judge one drawn stroke against the stroke that should come
 * next. `pending` lists template strokes not yet written (including expected).
 */
export function judgeStroke(user: Pt[], tmpl: Pt[][], expected: number, pending: number[], tol: Tolerance): StrokeVerdict {
  const target = fit(user, tmpl[expected], tol);
  if (target.fit === 'ok') return { kind: 'ok' };
  let best: { j: number; score: number } | null = null;
  for (const j of pending) {
    if (j === expected) continue;
    const f = fit(user, tmpl[j], tol);
    if (f.fit === 'ok' && (!best || f.score < best.score)) best = { j, score: f.score };
  }
  if (best && (target.fit === 'none' || best.score < target.score)) return { kind: 'order', stroke: best.j };
  if (target.fit === 'direction') return { kind: 'direction' };
  return { kind: 'miss' };
}

function bbox(strokes: Pt[][]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes)
    for (const p of s) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Scale and translate the drawing so its bounding box sits on the template's. */
export function alignTo(user: Pt[][], tmpl: Pt[][]): Pt[][] {
  if (!user.length) return user;
  const ub = bbox(user);
  const tb = bbox(tmpl);
  const s = Math.max(tb.w, tb.h) / Math.max(ub.w, ub.h, 1e-6);
  const ucx = ub.minX + ub.w / 2, ucy = ub.minY + ub.h / 2;
  const tcx = tb.minX + tb.w / 2, tcy = tb.minY + tb.h / 2;
  return user.map((st) => st.map((p) => ({ x: (p.x - ucx) * s + tcx, y: (p.y - ucy) * s + tcy })));
}

export type RecallStatus = 'ok' | 'direction' | 'order' | 'shape' | 'missing';

export interface RecallResult {
  correct: boolean;
  expected: number;
  got: number;
  /** One status per stroke position: max(expected, got) entries. */
  strokes: RecallStatus[];
  aligned: Pt[][];
  /** Another kana the drawing clearly resembles more than the target. */
  lookalike?: string;
}

/** How well a drawing matches a glyph stroke-for-stroke: lower is better. */
function drawingScore(drawn: Pt[][], tmpl: Pt[][], tol: Tolerance): number {
  if (drawn.length !== tmpl.length) return Infinity;
  const aligned = alignTo(drawn, tmpl);
  let total = 0;
  for (let i = 0; i < tmpl.length; i++) {
    const m = compare(aligned[i], tmpl[i]);
    total += m.fwd / tol.pos + m.shape / tol.shape;
  }
  return total / tmpl.length;
}

export interface Rival {
  char: string;
  pts: Pt[][];
}

/** A rival must beat the target by this factor to overturn a pass. */
const RIVAL_MARGIN = 0.8;

/**
 * Recall: judge a whole drawing after the learner presses Check. When the
 * drawing passes, it is also scored against `rivals` (other kana with the same
 * stroke count); if one fits clearly better, the learner probably wrote that
 * kana instead (ね for ぬ), so the answer is marked wrong.
 */
export function judgeRecall(user: Pt[][], tmpl: Pt[][], tol: Tolerance = TOLERANCE.recall, rivals: Rival[] = []): RecallResult {
  const drawn = user.filter((s) => !isTap(s));
  const aligned = alignTo(drawn, tmpl);
  const n = Math.max(aligned.length, tmpl.length);
  const strokes: RecallStatus[] = [];
  for (let i = 0; i < n; i++) {
    if (i >= aligned.length) {
      strokes.push('missing');
      continue;
    }
    if (i >= tmpl.length) {
      strokes.push('shape');
      continue;
    }
    const f = fit(aligned[i], tmpl[i], tol);
    if (f.fit === 'ok') strokes.push('ok');
    else if (f.fit === 'direction') strokes.push('direction');
    else if (tmpl.some((t, j) => j !== i && fit(aligned[i], t, tol).fit !== 'none')) strokes.push('order');
    else strokes.push('shape');
  }
  let correct = aligned.length === tmpl.length && strokes.every((s) => s === 'ok');
  let lookalike: string | undefined;
  if (correct && rivals.length) {
    const own = drawingScore(drawn, tmpl, tol);
    let best = own * RIVAL_MARGIN;
    for (const r of rivals) {
      const sc = drawingScore(drawn, r.pts, tol);
      if (sc < best) {
        best = sc;
        lookalike = r.char;
      }
    }
    if (lookalike) correct = false;
  }
  return { correct, expected: tmpl.length, got: aligned.length, strokes, aligned, lookalike };
}

/** SVG path data for a drawn polyline. */
export function toPathD(pts: Pt[]): string {
  if (!pts.length) return '';
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
}
