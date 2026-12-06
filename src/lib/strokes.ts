// Stroke geometry and handwriting checks.
//
// The question we answer is "is this recognisably the kana that was asked
// for?", not "was it written in the textbook way". So nothing here depends on
// stroke order, stroke direction, where a stroke starts (a ゜ circle can start
// anywhere and go either way), or even the number of strokes.
//
// The core measure is the chamfer distance between two sets of points: for
// every point in one set, the distance to the nearest point in the other,
// averaged both ways. It only looks at where ink is, not how it got there.
//
// - Guided / trace: each drawn stroke is matched against the strokes of the
//   kana that haven't been written yet, in any order and either direction.
// - From memory: the whole drawing is scaled onto the template and scored, and
//   also scored against every other kana. It passes if it fits the target
//   about as well as or better than any other kana, and isn't a scribble.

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

/** Points along a polyline about `spacing` units apart. */
export function densify(pts: Pt[], spacing = 2): Pt[] {
  return resample(pts, Math.max(2, Math.ceil(pathLength(pts) / spacing) + 1));
}

function meanNearest(a: Pt[], b: Pt[]): number {
  let sum = 0;
  for (const p of a) {
    let best = Infinity;
    for (const q of b) {
      const dx = p.x - q.x, dy = p.y - q.y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    sum += Math.sqrt(best);
  }
  return sum / a.length;
}

/** Symmetric mean nearest-point distance: blind to order, direction and start point. */
export function chamfer(a: Pt[], b: Pt[]): number {
  if (!a.length || !b.length) return Infinity;
  return (meanNearest(a, b) + meanNearest(b, a)) / 2;
}

/** Centre on the centroid and scale the larger side to 1: shape without position or size. */
function normalizeShape(pts: Pt[]): Pt[] {
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const b = bbox([pts]);
  const size = Math.max(b.w, b.h, 1e-6);
  return pts.map((p) => ({ x: (p.x - cx) / size, y: (p.y - cy) / size }));
}

// ── Guided / trace: one stroke at a time ──

export interface Tolerance {
  /** Max chamfer distance, in 109-unit grid coordinates. */
  pos: number;
  /** Max shape difference after scaling both strokes to unit size (see shapeDistance). */
  shape: number;
  /** Allowed range of drawn length ÷ template length. */
  lenMin: number;
  lenMax: number;
}

export const TOLERANCE: Record<'trace' | 'guided', Tolerance> = {
  // Tuned in strokes.test.ts against finger-like synthetic handwriting.
  trace: { pos: 12, shape: 0.16, lenMin: 0.4, lenMax: 2.5 },
  guided: { pos: 16, shape: 0.18, lenMin: 0.35, lenMax: 2.8 },
};

/** Dakuten ticks and the like: too small for their shape to be judged. */
const isShort = (tmpl: Pt[]) => pathLength(tmpl) < 16;

/** How well a drawn stroke fits a template stroke (lower is better), or null if it doesn't. */
export function strokeFit(user: Pt[], tmpl: Pt[], tol: Tolerance): number | null {
  const short = isShort(tmpl);
  const ratio = pathLength(user) / Math.max(pathLength(tmpl), 1e-6);
  if (!short && (ratio < tol.lenMin || ratio > tol.lenMax)) return null;
  const u = densify(user);
  const t = densify(tmpl);
  const pos = chamfer(u, t);
  if (pos > tol.pos) return null;
  if (!short && shapeDistance(user, tmpl) > tol.shape) return null;
  return pos;
}

/** A closed loop such as ゜: it may be started anywhere. */
const isLoop = (tmpl: Pt[]) => dist(tmpl[0], tmpl[tmpl.length - 1]) < 0.35 * pathLength(tmpl);

/**
 * Shape difference at unit size. Open strokes are compared point by point,
 * whichever way round fits better: direction doesn't matter, but a stroke
 * turned sideways does. Loops are compared as point sets, so the starting
 * point doesn't matter either.
 */
export function shapeDistance(user: Pt[], tmpl: Pt[]): number {
  const u = normalizeShape(resample(user, 48));
  const t = normalizeShape(resample(tmpl, 48));
  if (isLoop(tmpl)) return chamfer(u, t);
  const along = (a: Pt[]) => a.reduce((s, p, i) => s + dist(p, t[i]), 0) / a.length;
  return Math.min(along(u), along([...u].reverse()));
}

/** Too small to be a deliberate stroke (a tap or a slip). */
export const isTap = (user: Pt[]) => pathLength(user) < 2.5;

/**
 * Guided / trace: which not-yet-written template stroke (index) the drawn
 * stroke matches best, in any order or direction; null if none.
 */
export function judgeStroke(user: Pt[], tmpl: Pt[][], pending: number[], tol: Tolerance): number | null {
  let best: { j: number; score: number } | null = null;
  for (const j of pending) {
    const s = strokeFit(user, tmpl[j], tol);
    if (s !== null && (!best || s < best.score)) best = { j, score: s };
  }
  return best ? best.j : null;
}

// ── From memory: the whole kana ──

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

function nearestIdx(p: Pt, b: Pt[]): number {
  let best = Infinity, bi = 0;
  for (let i = 0; i < b.length; i++) {
    const dx = p.x - b[i].x, dy = p.y - b[i].y;
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  return bi;
}

/**
 * Best-fit alignment: start from the bounding-box fit, then repeatedly pair
 * points with their nearest neighbours (both ways) and solve for the
 * translation and per-axis scale that best bring the pairs together. The
 * total scale and stretch are limited, so a drawing can't be squashed onto
 * one corner of a different kana.
 */
function bestFit(drawn: Pt[][], tmplCloud: Pt[], tmplStrokes: Pt[][], iters = 6): Pt[][] {
  const start = alignTo(drawn, tmplStrokes);
  const base = start.flatMap((s) => densify(s, 3)); // points in bbox-aligned coordinates
  let sx = 1, sy = 1, tx = 0, ty = 0;
  const apply = (p: Pt) => ({ x: p.x * sx + tx, y: p.y * sy + ty });
  for (let k = 0; k < iters; k++) {
    const cur = base.map(apply);
    // Pairs of (base point, template point).
    const pa: Pt[] = [], pb: Pt[] = [];
    cur.forEach((p, i) => {
      pa.push(base[i]);
      pb.push(tmplCloud[nearestIdx(p, tmplCloud)]);
    });
    for (const q of tmplCloud) {
      pa.push(base[nearestIdx(q, cur)]);
      pb.push(q);
    }
    const solve = (get: (p: Pt) => number) => {
      let ma = 0, mb = 0;
      for (let i = 0; i < pa.length; i++) {
        ma += get(pa[i]);
        mb += get(pb[i]);
      }
      ma /= pa.length;
      mb /= pa.length;
      let cov = 0, v = 0;
      for (let i = 0; i < pa.length; i++) {
        cov += (get(pa[i]) - ma) * (get(pb[i]) - mb);
        v += (get(pa[i]) - ma) ** 2;
      }
      return { s: v > 1e-6 ? cov / v : 1, ma, mb };
    };
    const X = solve((p) => p.x), Y = solve((p) => p.y);
    // Limit total scale to ±25% of the bounding-box fit and stretch to ±25%.
    let nx = Math.min(Math.max(X.s, 0.8), 1.25), ny = Math.min(Math.max(Y.s, 0.8), 1.25);
    const g = Math.sqrt(nx * ny);
    const r = Math.min(Math.max(nx / ny, 0.8), 1.25);
    nx = g * Math.sqrt(r);
    ny = g / Math.sqrt(r);
    sx = nx;
    sy = ny;
    tx = X.mb - sx * X.ma;
    ty = Y.mb - sy * Y.ma;
  }
  return start.map((st) => st.map(apply));
}

function meanNearestTo(a: Pt[], b: Pt[]): number {
  if (!a.length || !b.length) return Infinity;
  let sum = 0;
  for (const p of a) {
    const q = b[nearestIdx(p, b)];
    sum += Math.hypot(p.x - q.x, p.y - q.y);
  }
  return sum / a.length;
}

/** Move a stroke (as a whole) up to `max` units toward the nearest ink. */
function slideToward(pts: Pt[], ink: Pt[], max: number): Pt[] {
  if (max <= 0 || !ink.length) return pts;
  let dx = 0, dy = 0;
  for (let k = 0; k < 3; k++) {
    let sx = 0, sy = 0;
    for (const p of pts) {
      const q = ink[nearestIdx({ x: p.x + dx, y: p.y + dy }, ink)];
      sx += q.x - (p.x + dx);
      sy += q.y - (p.y + dy);
    }
    dx += sx / pts.length;
    dy += sy / pts.length;
    const d = Math.hypot(dx, dy);
    if (d > max) {
      dx *= max / d;
      dy *= max / d;
    }
  }
  return pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

export type Mark = 'none' | 'dakuten' | 'handakuten';

/** ゛ / ゜ / nothing, from the character itself. */
export function markOf(char: string): Mark {
  const m = [...char.normalize('NFD')][1];
  return m === '\u3099' ? 'dakuten' : m === '\u309A' ? 'handakuten' : 'none';
}
const baseOf = (char: string) => [...char.normalize('NFD')][0];
/** Kana sharing a base shape (は/ば/ぱ); へ and ヘ are drawn the same, so they share one. */
const familyOf = (char: string) => (baseOf(char) === 'ヘ' ? 'へ' : baseOf(char));
export const sameFamily = (a: string, b: string) => familyOf(a) === familyOf(b);

interface Template {
  char: string;
  strokes: Pt[][];
  cloud: Pt[];
  /** Strokes without the ゛/゜ mark. */
  base: Pt[][];
  baseCloud: Pt[];
  /** Where marks go for this kana's family (は/ば/ぱ), if it has one. */
  markZone?: { minX: number; minY: number; maxX: number; maxY: number };
}

const templates = new Map<string, Template>();

export function templateFor(char: string): Template {
  let t = templates.get(char);
  if (t) return t;
  const strokes = glyphPoints(glyphFor(char)!);
  const mark = markOf(char);
  const base = strokes.slice(0, strokes.length - (mark === 'dakuten' ? 2 : mark === 'handakuten' ? 1 : 0));
  // The mark zone: where this family's ゛/゜ strokes sit (union over siblings).
  const family = Object.keys(GLYPHS).filter((c) => sameFamily(c, char) && markOf(c) !== 'none');
  const markStrokes = family.flatMap((c) => {
    const g = glyphPoints(glyphFor(c)!);
    return g.slice(g.length - (markOf(c) === 'dakuten' ? 2 : 1));
  });
  t = {
    char,
    strokes,
    cloud: strokes.flatMap((s) => densify(s, 3)),
    base,
    baseCloud: base.flatMap((s) => densify(s, 3)),
    markZone: markStrokes.length ? bbox(markStrokes) : undefined,
  };
  templates.set(char, t);
  return t;
}

export const RECALL = {
  /** A target stroke counts as written if its points are on average this close to ink. */
  cover: 7.5,
  /** Coverage: how far each model stroke may slide toward the ink first, since strokes drift independently. */
  coverShift: 6,
  /** Short strokes (dots, ticks) drift more in quick writing: their allowance grows by up to this factor. */
  shortBonus: 1,
  /** Strokes shorter than this get the bonus, in proportion. */
  shortLen: 30,
  /** A drawn stroke counts as stray if it is on average this far from the target. */
  extra: 11,
  /** An unrelated kana must fit this much better than the target to overrule it. */
  margin: 1.3,
  /** Mark detection: how far outside the family's mark area a ゛/゜ may land. */
  zonePad: 9,
  /** Mark detection: largest a ゛ tick or ゜ circle may be. */
  markMaxSize: 24,
};

/** Read the ゛/゜ in an aligned drawing; also returns which strokes were the mark. */
function detectMark(strokes: Pt[][], t: Template, opts = RECALL): { mark: Mark; idx: number[] } {
  const zone = t.markZone;
  if (!zone) return { mark: 'none', idx: [] };
  const pad = opts.zonePad;
  const idx: number[] = [];
  let circle = false;
  strokes.forEach((s, i) => {
    const b = bbox([s]);
    const cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
    const inZone = cx >= zone.minX - pad && cx <= zone.maxX + pad && cy >= zone.minY - pad && cy <= zone.maxY + pad;
    if (!inZone || Math.max(b.w, b.h) > opts.markMaxSize) return;
    idx.push(i);
    const len = pathLength(s);
    const gap = dist(s[0], s[s.length - 1]);
    const size = Math.max(b.w, b.h, 1e-6);
    // A ゜ is a loop: it ends near where it started, or travels far around a small box.
    if (len > 10 && (gap < 0.35 * len || len > 2.4 * size)) circle = true;
  });
  return { mark: idx.length === 0 ? 'none' : circle ? 'handakuten' : 'dakuten', idx };
}

export type RecallReason = 'ok' | 'empty' | 'mark' | 'missing' | 'extra' | 'lookalike';

export interface RecallResult {
  correct: boolean;
  reason: RecallReason;
  /** The kana the drawing looks more like, if we can name one. */
  lookalike?: string;
  /** The drawing as fitted onto the template (for display). */
  aligned: Pt[][];
  /** Template strokes (by index) that no ink covers. */
  uncovered: number[];
}

/** Raw measurements of a drawing against a target; judgeRecall applies thresholds. */
export interface RecallMeasure {
  aligned: Pt[][];
  want: Mark;
  mark: Mark;
  /** Per base stroke of the target: mean distance from its points to the nearest ink. */
  cover: number[];
  /** Length of each base stroke of the target. */
  baseLen: number[];
  /** Per drawn non-mark stroke: mean distance from its points to the target. */
  stray: number[];
  /** Chamfer distance to the target, and to the best-fitting unrelated kana. */
  own: number;
  rival?: { char: string; score: number };
}

/** How well a drawing fits kana `r` after best-fit alignment (chamfer distance; lower is better). */
export function fitTo(user: Pt[][], r: string): number {
  const rt = templateFor(r);
  const al = bestFit(user.filter((s) => s.length > 0), rt.cloud, rt.strokes);
  return chamfer(al.flatMap((s) => densify(s, 3)), rt.cloud);
}

export function measureRecall(user: Pt[][], char: string, rivals: string[] = [], opts = RECALL): RecallMeasure | null {
  const drawn = user.filter((s) => s.length > 0);
  if (!drawn.length) return null;
  const t = templateFor(char);
  const aligned = bestFit(drawn, t.cloud, t.strokes);
  const cloudOf = (al: Pt[][]) => al.flatMap((s) => densify(s, 3));
  const own = chamfer(cloudOf(aligned), t.cloud);

  // Read the ゛/゜ from whichever family member (は/ば/ぱ) the drawing fits best:
  // fitted onto an unmarked kana, a mark can get pushed away from where marks go.
  let markFit = aligned;
  if (t.markZone) {
    let best = own;
    for (const c of Object.keys(GLYPHS)) {
      if (c === char || !sameFamily(c, char) || [...c].length !== 1) continue;
      const ft = templateFor(c);
      const al = bestFit(drawn, ft.cloud, ft.strokes);
      const sc = chamfer(cloudOf(al), ft.cloud);
      if (sc < best) {
        best = sc;
        markFit = al;
      }
    }
  }
  const { mark, idx: markIdx } = detectMark(markFit, t, opts);

  const body = aligned.filter((_, i) => !markIdx.includes(i));
  const ink = body.flatMap((s) => densify(s, 2.5));
  const cover = t.base.map((s) => meanNearestTo(slideToward(densify(s, 2.5), ink, opts.coverShift), ink));
  const stray = body.filter((s) => pathLength(s) > 4).map((s) => meanNearestTo(densify(s, 2.5), t.baseCloud));

  // The unrelated kana the drawing fits best.
  let rival: RecallMeasure['rival'];
  for (const r of rivals) {
    if (sameFamily(r, char)) continue; // same family: the mark check decides
    const score = fitTo(drawn, r);
    if (!rival || score < rival.score) rival = { char: r, score };
  }
  return { aligned, want: markOf(char), mark, cover, baseLen: t.base.map(pathLength), stray, own, rival };
}

/** Apply the thresholds in `opts` to a measurement. */
export function decideRecall(m: RecallMeasure | null, char: string, opts = RECALL): RecallResult {
  if (!m) return { correct: false, reason: 'empty', aligned: [], uncovered: [] };
  const fail = (reason: RecallReason, extra: Partial<RecallResult> = {}): RecallResult => ({
    correct: false,
    reason,
    aligned: m.aligned,
    uncovered: [],
    ...extra,
  });
  // 1. Every stroke of the kana (apart from the mark) must be covered by ink.
  const limit = (len: number) => opts.cover * (1 + opts.shortBonus * Math.max(0, 1 - len / opts.shortLen));
  const uncovered = m.cover.map((d, i) => (d > limit(m.baseLen[i]) ? i : -1)).filter((i) => i >= 0);
  if (uncovered.length) return fail('missing', { uncovered });
  // 2. The ゛/゜ must be the right kind, or absent.
  if (m.mark !== m.want) {
    const sibling = Object.keys(GLYPHS).find((c) => baseOf(c) === baseOf(char) && markOf(c) === m.mark && c.length === 1);
    return fail('mark', { lookalike: sibling });
  }
  // 3. No stray strokes where the kana has none.
  if (m.stray.some((d) => d > opts.extra)) return fail('extra');
  // 4. No unrelated kana should fit clearly better.
  if (m.rival && m.own > m.rival.score * opts.margin) return fail('lookalike', { lookalike: m.rival.char });
  return { correct: true, reason: 'ok', aligned: m.aligned, uncovered: [] };
}

/**
 * From memory: is the drawing recognisably `char`? Order, direction, starting
 * point and stroke count are all ignored. `rivals` are the other kana it
 * could be mistaken for (see rivals.ts).
 */
export function judgeRecall(user: Pt[][], char: string, rivals: string[] = [], opts = RECALL): RecallResult {
  return decideRecall(measureRecall(user, char, rivals, opts), char, opts);
}

/** SVG path data for a drawn polyline. */
export function toPathD(pts: Pt[]): string {
  if (!pts.length) return '';
  if (pts.length === 1) pts = [pts[0], pts[0]]; // a tap: a zero-length line still draws a round dot
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
}
