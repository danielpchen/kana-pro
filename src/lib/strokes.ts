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

/** The scale-and-translate that puts the drawing's bounding box on the template's. */
function boxTransform(user: Pt[][], tmpl: Pt[][]): (p: Pt) => Pt {
  const ub = bbox(user);
  const tb = bbox(tmpl);
  const s = Math.max(tb.w, tb.h) / Math.max(ub.w, ub.h, 1e-6);
  const ucx = ub.minX + ub.w / 2, ucy = ub.minY + ub.h / 2;
  const tcx = tb.minX + tb.w / 2, tcy = tb.minY + tb.h / 2;
  return (p) => ({ x: (p.x - ucx) * s + tcx, y: (p.y - ucy) * s + tcy });
}

/** Scale and translate the drawing so its bounding box sits on the template's. */
export function alignTo(user: Pt[][], tmpl: Pt[][]): Pt[][] {
  if (!user.length) return user;
  const f = boxTransform(user, tmpl);
  return user.map((st) => st.map(f));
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
  return bestFitWith(drawn, [], tmplCloud, tmplStrokes, iters).fit;
}

/** bestFit, also carrying `also` along with the same transform (without fitting it). */
/** Best fit: share of point pairs it listens to, and how far it may rescale the outline fit. */
const FIT_KEEP = 0.9;
const FIT_SCALE = 1.25;

function bestFitWith(drawn: Pt[][], also: Pt[][], tmplCloud: Pt[], tmplStrokes: Pt[][], iters = 6, from?: (p: Pt) => Pt) {
  // Start from the bounding-box fit, or from a given placement (scale and stretch limits are relative to it).
  const box = from ?? boxTransform(drawn, tmplStrokes);
  const start = drawn.map((st) => st.map(box));
  const base = start.flatMap((s) => densify(s, 3)); // points in bbox-aligned coordinates
  let sx = 1, sy = 1, tx = 0, ty = 0;
  const apply = (p: Pt) => ({ x: p.x * sx + tx, y: p.y * sy + ty });
  for (let k = 0; k < iters; k++) {
    const cur = base.map(apply);
    // Pairs of (base point, template point), nearest neighbours both ways.
    const all: { a: Pt; b: Pt; d: number }[] = [];
    cur.forEach((p, i) => {
      const q = tmplCloud[nearestIdx(p, tmplCloud)];
      all.push({ a: base[i], b: q, d: dist(p, q) });
    });
    for (const q of tmplCloud) {
      const i = nearestIdx(q, cur);
      all.push({ a: base[i], b: q, d: dist(cur[i], q) });
    }
    // Trimmed: the worst-matched pairs (a tail drawn short, a stray mark) don't drag the fit.
    const cut = [...all.map((x) => x.d)].sort((a, b) => a - b)[Math.floor(FIT_KEEP * (all.length - 1))];
    const kept = all.filter((x) => x.d <= Math.max(cut, 4));
    const pa = kept.map((x) => x.a), pb = kept.map((x) => x.b);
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
    // Limit total scale to ±25% of the bounding-box fit, and stretch to ±25%.
    let nx = Math.min(Math.max(X.s, 1 / FIT_SCALE), FIT_SCALE), ny = Math.min(Math.max(Y.s, 1 / FIT_SCALE), FIT_SCALE);
    const g = Math.sqrt(nx * ny);
    const r = Math.min(Math.max(nx / ny, 0.8), 1.25);
    nx = g * Math.sqrt(r);
    ny = g / Math.sqrt(r);
    sx = nx;
    sy = ny;
    tx = X.mb - sx * X.ma;
    ty = Y.mb - sy * Y.ma;
  }
  const map = (p: Pt) => apply(box(p));
  return { fit: drawn.map((st) => st.map(map)), also: also.map((st) => st.map(map)), map };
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
  /** The family's kana by mark (は / ば / ぱ), same script as this one where possible. */
  family: Partial<Record<Mark, string>>;
}

const templates = new Map<string, Template>();

export function templateFor(char: string): Template {
  let t = templates.get(char);
  if (t) return t;
  const strokes = glyphPoints(glyphFor(char)!);
  const mark = markOf(char);
  const base = strokes.slice(0, strokes.length - (mark === 'dakuten' ? 2 : mark === 'handakuten' ? 1 : 0));
  // The mark zone: where this family's ゛/゜ strokes sit (union over siblings).
  const members = Object.keys(GLYPHS).filter((c) => sameFamily(c, char) && [...c].length === 1);
  const byMark: Partial<Record<Mark, string>> = {};
  // Prefer the same script (ば for は), falling back to the twin (ベ for べ… are identical anyway).
  for (const c of [...members.filter((c) => baseOf(c) === baseOf(char)), ...members]) byMark[markOf(c)] ??= c;
  const family = members.filter((c) => markOf(c) !== 'none');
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
    family: byMark,
  };
  templates.set(char, t);
  return t;
}

export const RECALL = {
  /** A target stroke counts as written if its points are on average this close to ink. */
  cover: 7.5,
  /** Coverage: how far each model stroke may slide toward the ink first, since strokes drift independently. */
  coverShift: 6,
  /** …or be matched by a drawn stroke of the same shape (this close, after centring both) whose centre is within matchRadius. */
  matchShape: 5,
  matchRadius: 18,
  /** A stroke drifted further than matchRadius (up to matchFar) still counts if its shape is this close: a near-copy rarely belongs elsewhere. */
  matchFar: 26,
  matchFarShape: 2.5,
  /** Short strokes (dots, ticks) drift more in quick writing: their allowance grows by up to this factor. */
  shortBonus: 1,
  /** Strokes shorter than this get the bonus, in proportion. */
  shortLen: 20,
  /** A drawn stroke counts as stray if it is on average this far from the target. */
  extra: 12.5,
  /** An unrelated kana must fit this much better than the target to overrule it. */
  margin: 1.4,
  /** Mark detection: how far outside the family's mark area a ゛/゜ may land. */
  zonePad: 15,
  /** Mark detection: largest a ゛ tick or ゜ circle may be (people write them big). */
  markMaxSize: 34,
  /** A ゛/゜ stroke must be on average at least this far from the kana's own strokes. */
  markApart: 4,
};

/** ゛ ticks or a ゜ loop, from the strokes taken to be the mark ('none' if they are neither). */
function markKind(strokes: Pt[][]): Mark {
  if (!strokes.length) return 'none';
  const shape = strokes.map((s) => {
    const b = bbox([s]);
    const side = Math.max(b.w, b.h, 1e-6);
    const len = pathLength(s);
    const gap = dist(s[0], s[s.length - 1]);
    // A ゜ is a loop: it ends near where it started, or travels far around a small box.
    if (len > 10 && (gap < 0.35 * len || len > 2.4 * side)) return 'loop';
    // Two ticks joined in one stroke zigzag.
    return len > 1.7 * side && side > 4 ? 'zigzag' : 'tick';
  });
  if (shape.includes('loop')) return strokes.length === 1 ? 'handakuten' : 'none'; // ゜ is one loop, alone
  // ゛ is two ticks, or one zigzag; a single straight tick or dot is not a mark.
  return strokes.length >= 2 || shape[0] === 'zigzag' ? 'dakuten' : 'none';
}

/** Per base stroke of `t`: mean distance from its points to the ink, after sliding toward it. */
function coverage(t: Template, body: Pt[][], opts = RECALL): number[] {
  const ink = body.flatMap((s) => densify(s, 2.5));
  const near = t.base.map((s) => meanNearestTo(slideToward(densify(s, 2.5), ink, opts.coverShift), ink));
  // A model stroke also counts as written if one of the drawn strokes, not used for
  // another model stroke, has its shape and is roughly where it goes (か's third stroke
  // written lower or closer in). A forgotten stroke has no such partner.
  const match = matchStrokes(t.base, body, opts);
  return near.map((d, i) => Math.min(d, match[i]));
}

/** One-to-one pairing of model strokes with drawn strokes of similar shape nearby; the shape difference per model stroke (Infinity if unpaired). */
function matchStrokes(model: Pt[][], drawn: Pt[][], opts = RECALL): number[] {
  const centre = (s: Pt[]) => {
    const c = s.reduce((a, p) => ({ x: a.x + p.x, y: a.y + p.y }), { x: 0, y: 0 });
    return { x: c.x / s.length, y: c.y / s.length };
  };
  const shift = (s: Pt[], c: Pt) => s.map((p) => ({ x: p.x - c.x, y: p.y - c.y }));
  const m = model.map((s) => ({ pts: densify(s, 2.5), c: centre(s), len: pathLength(s) }));
  const d = drawn.map((s) => ({ pts: densify(s, 2.5), c: centre(s), len: pathLength(s) }));
  const cand: { i: number; j: number; cost: number; far: number }[] = [];
  m.forEach((a, i) =>
    d.forEach((b, j) => {
      const far = dist(a.c, b.c);
      if (far > opts.matchFar) return;
      const ratio = b.len / Math.max(a.len, 1e-6);
      if (ratio < 0.5 || ratio > 2) return;
      const cost = chamfer(shift(a.pts, a.c), shift(b.pts, b.c));
      if (cost <= opts.matchShape) cand.push({ i, j, cost, far });
    }),
  );
  // A drawn stroke's home: the nearest model stroke it resembles. It may stand in
  // for a model stroke further away than matchRadius only if that is its home and
  // the likeness is close, so one of two parallel bars (キ) can't cover for both.
  const home = new Map<number, { i: number; far: number }>();
  for (const c of cand) if (!home.has(c.j) || c.far < home.get(c.j)!.far) home.set(c.j, c);
  const pairs = cand.filter((c) => c.far <= opts.matchRadius || (home.get(c.j)!.i === c.i && c.cost <= opts.matchFarShape));
  pairs.sort((a, b) => a.cost - b.cost);
  const out = model.map(() => Infinity);
  const usedJ = new Set<number>();
  for (const p of pairs) {
    if (out[p.i] !== Infinity || usedJ.has(p.j)) continue;
    out[p.i] = p.cost;
    usedJ.add(p.j);
  }
  return out;
}
/** Where segment p–q crosses segment r–s, if it does. */
function segmentHit(p: Pt, q: Pt, r: Pt, s: Pt): Pt | null {
  const d = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);
  if (!d) return null;
  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / d;
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / d;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) } : null;
}

/** Distance along a stroke to each of its points. */
const alongStroke = (s: Pt[]) => s.reduce<number[]>((c, p, i) => [...c, i ? c[i - 1] + dist(s[i - 1], p) : 0], []);

/**
 * How many times the strokes cross each other (or a stroke crosses itself, as
 * when two strokes are joined without lifting the pen).
 */
export function crossings(strokes: Pt[][]): number {
  const hit = (p: Pt, q: Pt, r: Pt, s: Pt) => !!segmentHit(p, q, r, s);
  // Distance along each stroke, so a wobble's tiny self-loop isn't counted.
  const along = strokes.map(alongStroke);
  let n = 0;
  for (let a = 0; a < strokes.length; a++)
    for (let b = a; b < strokes.length; b++)
      for (let i = 0; i < strokes[a].length - 1; i++)
        for (let j = a === b ? i + 2 : 0; j < strokes[b].length - 1; j++)
          if ((a !== b || along[a][j] - along[a][i] > 6) && hit(strokes[a][i], strokes[a][i + 1], strokes[b][j], strokes[b][j + 1])) n++;
  return n;
}

/**
 * せ and セ differ in one detail the overall shape barely shows: in せ the
 * horizontal is crossed by both downstrokes, while セ's right part hangs from
 * its end. So a drawing of せ/ぜ needs at least two crossings. (The reverse,
 * at most one crossing for セ/ゼ, would reject too much genuine セ: a joined
 * or bent stroke easily adds a crossing.)
 */
const MIN_CROSSINGS: Record<string, { n: number; otherwise: string }> = {
  せ: { n: 2, otherwise: 'セ' },
  ぜ: { n: 2, otherwise: 'ゼ' },
};

/**
 * The reverse: セ/ゼ must not have せ's third stroke, a near-vertical one that
 * crosses the horizontal to the right of the stroke that bends at the bottom.
 * セ's right part hangs from the end of the horizontal, so it never qualifies.
 * (ㄝ has the same build as せ.) It must reach a little above the horizontal:
 * merely touching it, as a wobble at セ's corner can, isn't crossing.
 */
const NO_RIGHT_VERTICAL: Record<string, string> = { セ: 'せ', ゼ: 'ぜ' };
const RIGHT_VERTICAL = {
  /** Most a "vertical" may lean, and a "horizontal" may slope (degrees). */
  lean: 30,
  slope: 50,
  /** How far along each stroke, either side of the crossing, its direction is taken. */
  reach: 12,
  /** How far above the horizontal the vertical must reach. */
  above: 3,
  /** How far right of the bending stroke the crossing must be. */
  apart: 5,
  /** Bumps allowed when climbing the bending stroke from its lowest point. */
  slack: 6,
};

export function hasRightVertical(strokes: Pt[][], o = RIGHT_VERTICAL): boolean {
  strokes = strokes.filter((s) => s.length > 1);
  if (!strokes.length) return false;
  const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
  const along = strokes.map(alongStroke);
  // The bending stroke reaches lowest. Its downstroke is found by climbing from that
  // lowest point, whichever way along the stroke climbs higher (the other way is the
  // bottom's rightward tail, or a stroke joined to it).
  let bent = 0, lowest = 0, low = -Infinity;
  strokes.forEach((s, si) => s.forEach((p, i) => { if (p.y > low) { low = p.y; bent = si; lowest = i; } }));
  const B = strokes[bent];
  const climb = (step: number) => {
    const run: number[] = [];
    let top = Infinity;
    for (let k = lowest; k >= 0 && k < B.length; k += step) {
      if (B[k].y > top + o.slack) break;
      top = Math.min(top, B[k].y);
      run.push(k);
    }
    return { run, top };
  };
  const a = climb(-1), b = climb(1), up = a.top < b.top ? a : b;
  const upper = up.run.filter((k) => B[k].y < up.top + 12);
  const bendX = upper.reduce((t, k) => t + B[k].x, 0) / upper.length;
  const downstroke = new Set(up.run);

  /** Point at distance d along stroke s (the first sample at or past it). */
  const at = (s: number, d: number) => strokes[s][along[s].findIndex((c) => c >= d)];
  for (let h = 0; h < strokes.length; h++)
    for (let v = 0; v < strokes.length; v++)
      for (let i = 0; i < strokes[h].length - 1; i++)
        for (let j = 0; j < strokes[v].length - 1; j++) {
          if (h === v && Math.abs(along[h][j] - along[h][i]) <= 6) continue;
          if (v === bent && (downstroke.has(j) || downstroke.has(j + 1))) continue; // the bending stroke itself
          const p = segmentHit(strokes[h][i], strokes[h][i + 1], strokes[v][j], strokes[v][j + 1]);
          if (!p || p.x - bendX < o.apart) continue;
          // Stroke h is near-horizontal here (over the same reach)...
          const hd = at(h, along[h][i] - o.reach) ?? strokes[h][0];
          const he = at(h, along[h][i + 1] + o.reach) ?? strokes[h][strokes[h].length - 1];
          if (Math.abs(he.y - hd.y) > Math.abs(he.x - hd.x) * tan(o.slope)) continue;
          // ...and stroke v near-vertical (up to `reach` either way, as far as it goes),
          // reaching `above` over the horizontal and on below it.
          const d = along[v][j] + dist(strokes[v][j], p), len = along[v][along[v].length - 1];
          const e1 = at(v, Math.max(0, d - o.reach)), e2 = at(v, Math.min(len, d + o.reach));
          const top = e1.y < e2.y ? e1 : e2, bot = e1.y < e2.y ? e2 : e1;
          if (p.y - top.y < o.above || bot.y <= p.y) continue;
          if (Math.abs(bot.x - top.x) > Math.abs(bot.y - top.y) * tan(o.lean)) continue;
          return true;
        }
  return false;
}

const coverLimit = (len: number, opts = RECALL) => opts.cover * (1 + opts.shortBonus * Math.max(0, 1 - len / opts.shortLen));

/**
 * Which strokes, if any, are the ゛/゜? Every small stroke is a candidate, and
 * each choice of candidates is tried: the rest is fitted onto the kana's base
 * (は for ば). A choice is allowed if the chosen strokes land up and to the
 * right of the kana, near or beyond where marks go (people often write them
 * high or far out), and the rest still covers the whole base: so か's third
 * stroke or ぶ's dots are never taken for a ゛. The allowed choice taking the
 * most strokes wins; if none leaves the base complete, the best-fitting one.
 */
function readMark(drawn: Pt[][], t: Template, opts = RECALL): { body: Pt[][]; mark: Mark; bodyScore: number } {
  const zone = t.markZone!;
  const size = Math.max(bbox(drawn).w, bbox(drawn).h);
  const small = drawn
    .map((s, i) => ({ i, side: Math.max(bbox([s]).w, bbox([s]).h) }))
    .filter((c) => c.side <= 0.4 * size)
    .sort((a, b) => a.side - b.side)
    .slice(0, 5)
    .map((c) => c.i);
  const cloudOf = (al: Pt[][]) => al.flatMap((s) => densify(s, 3));
  const baseLen = t.base.map((s) => pathLength(s));
  // Where the whole drawing lands on the kana a mark kind would make (が for ticks).
  const placements = new Map<Mark, (p: Pt) => Pt>();
  const placementFor = (mark: Mark) => {
    if (!placements.has(mark)) {
      const m = templateFor(t.family[mark] ?? t.family.dakuten ?? t.family.handakuten!);
      placements.set(mark, bestFitWith(drawn, [], m.cloud, m.strokes).map);
    }
    return placements.get(mark)!;
  };
  type Reading = { body: Pt[][]; mark: Mark; bodyScore: number; n: number; complete: boolean };
  let best: Reading | null = null;
  const better = (a: Reading, b: Reading | null) =>
    !b || (a.complete !== b.complete ? a.complete : a.complete && a.n !== b.n ? a.n > b.n : a.bodyScore < b.bodyScore);
  for (let mask = 0; mask < 1 << small.length; mask++) {
    const chosen = small.filter((_, k) => mask & (1 << k));
    if (chosen.length > 2) continue; // ゛ is two ticks, ゜ one loop
    const rest = drawn.filter((_, i) => !chosen.includes(i));
    const marks = drawn.filter((_, i) => chosen.includes(i));
    if (!rest.length) continue;
    const mark = markKind(marks);
    if (chosen.length && mark === 'none') continue; // a lone tick or dot is part of the kana, or stray
    // Fit the rest onto the base, starting from where the whole drawing landed: a mark
    // written far out can't squash the kana, and an incomplete kana isn't stretched to fill
    // the gap of a forgotten stroke.
    const { fit, also } = bestFitWith(rest, marks, t.baseCloud, t.base, 6, placementFor(mark));
    const pad = opts.zonePad;
    const placed = also.every((s) => {
      const b = bbox([s]);
      const cx = b.minX + b.w / 2, cy = b.minY + b.h / 2;
      return cx >= zone.minX - pad && cy <= zone.maxY + pad && cx <= VIEW + 40 && cy >= -40 && Math.max(b.w, b.h) <= opts.markMaxSize;
    });
    if (!placed) continue;
    // A mark sits apart from the kana's own strokes (か's third stroke or ぶ's dots don't),
    // and the rest is a complete kana without it.
    const apart = also.every((s) => meanNearestTo(densify(s, 2.5), t.baseCloud) >= opts.markApart);
    const complete = apart && coverage(t, fit, opts).every((d, i) => d <= coverLimit(baseLen[i], opts));
    const body = fit;
    const r: Reading = { body, mark, bodyScore: chamfer(cloudOf(fit), t.baseCloud), n: chosen.length, complete };
    if (better(r, best)) best = r;
  }
  return best!; // choosing no strokes is always allowed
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
  /** How often the strokes (without ゛/゜) cross, for kana told apart by it (see MIN_CROSSINGS). */
  crossings?: number;
  /** Whether it has せ's third stroke, for セ/ゼ (see NO_RIGHT_VERTICAL). */
  rightVertical?: boolean;
}

/** How well a drawing fits kana `r` after best-fit alignment (chamfer distance; lower is better). */
export function fitTo(user: Pt[][], r: string): number {
  const rt = templateFor(r);
  const al = bestFit(user.filter((s) => s.length > 0), rt.cloud, rt.strokes);
  return chamfer(al.flatMap((s) => densify(s, 3)), rt.cloud);
}

export function measureRecall(
  user: Pt[][],
  char: string,
  rivals: string[] = [],
  opts = RECALL,
  /** Precomputed fitTo(user, r) by kana, to save time when judging one drawing many ways (tests). */
  fits?: Map<string, number>,
): RecallMeasure | null {
  const drawn = user.filter((s) => s.length > 0);
  if (!drawn.length) return null;
  const t = templateFor(char);
  const aligned = bestFit(drawn, t.cloud, t.strokes);
  const cloudOf = (al: Pt[][]) => al.flatMap((s) => densify(s, 3));
  const own = chamfer(cloudOf(aligned), t.cloud);

  let body = aligned;
  let mark: Mark = 'none';
  if (t.markZone) ({ body, mark } = readMark(drawn, t, opts));
  const cover = coverage(t, body, opts);
  const stray = body.filter((s) => pathLength(s) > 4).map((s) => meanNearestTo(densify(s, 2.5), t.baseCloud));

  // The unrelated kana the drawing fits best, among those it reads consistently as: a
  // rival with a ゛ (ぢ) only counts if the drawing has one, and an unmarked one (か) only if it hasn't.
  let rival: RecallMeasure['rival'];
  const scored = rivals
    .filter((r) => !sameFamily(r, char)) // same family: the mark check decides
    .map((r) => ({ char: r, score: fits?.get(r) ?? fitTo(drawn, r) }))
    .sort((a, b) => a.score - b.score);
  for (const r of scored.slice(0, 6)) {
    const rt = templateFor(r.char);
    if (!rt.markZone || readMark(drawn, rt, opts).mark === markOf(r.char)) {
      rival = r;
      break;
    }
  }
  const cross = MIN_CROSSINGS[char] ? crossings(body) : undefined;
  const rightVertical = NO_RIGHT_VERTICAL[char] ? hasRightVertical(body) : undefined;
  return { aligned, want: markOf(char), mark, cover, baseLen: t.base.map(pathLength), stray, own, rival, crossings: cross, rightVertical };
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
  const uncovered = m.cover.map((d, i) => (d > coverLimit(m.baseLen[i], opts) ? i : -1)).filter((i) => i >= 0);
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
  // 5. Kana told apart by how their strokes cross (せ/セ).
  const need = MIN_CROSSINGS[char];
  if (need && m.crossings !== undefined && m.crossings < need.n) return fail('lookalike', { lookalike: need.otherwise });
  if (m.rightVertical && NO_RIGHT_VERTICAL[char]) return fail('lookalike', { lookalike: NO_RIGHT_VERTICAL[char] });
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
