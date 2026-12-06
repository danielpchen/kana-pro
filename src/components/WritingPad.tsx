import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useI18n, type Key } from '../i18n';
import { ITEMS, isWritable } from '../data/kana';
import {
  glyphFor,
  glyphPoints,
  isTap,
  judgeRecall,
  judgeStroke,
  toPathD,
  TOLERANCE,
  VIEW,
  type Pt,
  type RecallResult,
  type Rival,
} from '../lib/strokes';
import { GridLines, StrokeAnimation } from './StrokeAnimation';
import { Jp } from './Jp';

export type WriteLevel = 'trace' | 'guided' | 'recall';

export interface PadResult {
  correct: boolean;
  mistakes: number;
  gaveUp: boolean;
}

interface Props {
  char: string;
  level: WriteLevel;
  onComplete?: (r: PadResult) => void;
}

type Feedback = { tone: 'info' | 'good' | 'bad'; text: string };

/** Writable kana with the same number of strokes: candidates for "looks more like…". */
function rivalsFor(char: string): Rival[] {
  const n = glyphFor(char)?.strokes.length ?? 0;
  return ITEMS.filter((it) => isWritable(it) && it.char !== char && glyphFor(it.char)?.strokes.length === n).map((it) => ({
    char: it.char,
    pts: glyphPoints(glyphFor(it.char)!),
  }));
}

/**
 * Square writing area on the KanjiVG 109×109 grid.
 * trace / guided: each stroke is judged as soon as it is drawn and, if right,
 * snaps to the model stroke. recall: draw freely, then press Check.
 */
export function WritingPad({ char, level, onComplete }: Props) {
  const { t } = useI18n();
  const glyph = glyphFor(char)!;
  const tmpl = useMemo(() => glyphPoints(glyph), [glyph]);
  const svgRef = useRef<SVGSVGElement>(null);

  const [done, setDone] = useState<number[]>([]); // template strokes written (guided/trace)
  const [drawn, setDrawn] = useState<Pt[][]>([]); // user strokes (recall)
  const [current, setCurrent] = useState<Pt[] | null>(null);
  const [wrong, setWrong] = useState<{ pts: Pt[]; id: number } | null>(null);
  const [misses, setMisses] = useState(0); // on the current stroke
  const [mistakes, setMistakes] = useState(0); // whole character
  const [hint, setHint] = useState<{ stroke: number; id: number } | null>(null);
  const [usedHint, setUsedHint] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>({ tone: 'info', text: '' });
  const [recall, setRecall] = useState<RecallResult | null>(null);
  const [finished, setFinished] = useState<PadResult | null>(null);
  const [showModel, setShowModel] = useState(false);
  const drawing = useRef<Pt[] | null>(null);

  // Reset whenever the character or level changes.
  useEffect(() => {
    setDone([]);
    setDrawn([]);
    setCurrent(null);
    setWrong(null);
    setMisses(0);
    setMistakes(0);
    setHint(null);
    setUsedHint(false);
    setRecall(null);
    setFinished(null);
    setShowModel(false);
    setFeedback({ tone: 'info', text: level === 'recall' ? '' : t('write.fb.start') });
    // Not keyed on t: switching language shouldn't wipe the drawing.
  }, [char, level]);

  const next = done.length;
  const total = tmpl.length;

  function finish(r: PadResult) {
    setFinished(r);
    onComplete?.(r);
  }

  function toLocal(e: PointerEvent<SVGSVGElement>): Pt[] {
    const rect = svgRef.current!.getBoundingClientRect();
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const list = events.length ? events : [e.nativeEvent];
    return list.map((ev) => ({
      x: ((ev.clientX - rect.left) / rect.width) * VIEW,
      y: ((ev.clientY - rect.top) / rect.height) * VIEW,
    }));
  }

  function onDown(e: PointerEvent<SVGSVGElement>) {
    if (finished) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* some synthetic/stylus pointers can't be captured; drawing still works */
    }
    drawing.current = toLocal(e);
    setCurrent(drawing.current);
  }

  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (!drawing.current) return;
    drawing.current = [...drawing.current, ...toLocal(e)];
    setCurrent(drawing.current);
  }

  function onUp() {
    const pts = drawing.current;
    drawing.current = null;
    setCurrent(null);
    if (!pts || isTap(pts)) return;
    if (level === 'recall') {
      setDrawn((d) => [...d, pts]);
      return;
    }
    judgeLive(pts);
  }

  function judgeLive(pts: Pt[]) {
    const pending = tmpl.map((_, i) => i).filter((i) => !done.includes(i));
    const v = judgeStroke(pts, tmpl, next, pending, TOLERANCE[level === 'trace' ? 'trace' : 'guided']);
    if (v.kind === 'ok') {
      const nowDone = [...done, next];
      setDone(nowDone);
      setMisses(0);
      setHint(null);
      if (nowDone.length === total) {
        const correct = mistakes <= 1 && !usedHint;
        setFeedback({
          tone: 'good',
          text: mistakes === 0 ? t('write.fb.perfect') : t('write.fb.done', { n: mistakes }),
        });
        finish({ correct, mistakes, gaveUp: false });
      } else {
        setFeedback({ tone: 'good', text: t('write.fb.ok', { n: nowDone.length + 1 }) });
      }
      return;
    }
    setWrong({ pts, id: Date.now() });
    setMistakes((m) => m + 1);
    const m = misses + 1;
    setMisses(m);
    const n = next + 1;
    if (m >= 2) {
      setHint({ stroke: next, id: Date.now() });
      setUsedHint(true);
      setFeedback({ tone: 'bad', text: t('write.fb.hint', { n }) });
    } else if (v.kind === 'direction') setFeedback({ tone: 'bad', text: t('write.fb.direction', { n }) });
    else if (v.kind === 'order') setFeedback({ tone: 'bad', text: t('write.fb.order', { m: v.stroke + 1, n }) });
    else setFeedback({ tone: 'bad', text: t('write.fb.miss', { n }) });
  }

  function check() {
    const r = judgeRecall(drawn, tmpl, TOLERANCE.recall, rivalsFor(char));
    setRecall(r);
    setShowModel(true);
    const bad = r.strokes.filter((s) => s !== 'ok').length;
    setFeedback(
      r.correct
        ? { tone: 'good', text: t('write.fb.perfect') }
        : {
            tone: 'bad',
            text: r.lookalike
              ? t('write.recall.lookalike', { c: r.lookalike })
              : r.got !== r.expected
                ? t('write.recall.count', { e: r.expected, n: r.got })
                : t('write.fb.done', { n: bad }),
          },
    );
    finish({ correct: r.correct, mistakes: bad, gaveUp: false });
  }

  function giveUp() {
    setShowModel(true);
    setFeedback({ tone: 'info', text: '' });
    finish({ correct: false, mistakes, gaveUp: true });
  }

  function retry() {
    setDone([]);
    setDrawn([]);
    setRecall(null);
    setFinished(null);
    setShowModel(false);
    setMisses(0);
    setMistakes(0);
    setHint(null);
    setUsedHint(false);
    setFeedback({ tone: 'info', text: level === 'recall' ? '' : t('write.fb.start') });
  }

  const showGhost = level === 'trace';
  const nextHint = level === 'trace' && !finished && next < total ? next : null;

  return (
    <div className="pad-wrap">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        className={`pad ${finished ? 'pad-finished' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="img"
        aria-label={char}
      >
        <GridLines />
        {showGhost && glyph.strokes.map((d, i) => <path key={`g${i}`} d={d} className="stroke-ghost" />)}
        {nextHint !== null && (
          <>
            <path d={glyph.strokes[nextHint]} className="stroke-next" />
            <circle cx={tmpl[nextHint][0].x} cy={tmpl[nextHint][0].y} r={2.6} className="stroke-start" />
          </>
        )}
        {done.map((i) => (
          <path key={`d${i}`} d={glyph.strokes[i]} className="stroke-ink" />
        ))}
        {hint && (
          <g key={`hint-${hint.id}`}>
            <path d={glyph.strokes[hint.stroke]} pathLength={1} className="stroke-hint" />
            <circle cx={tmpl[hint.stroke][0].x} cy={tmpl[hint.stroke][0].y} r={2.6} className="stroke-start" />
          </g>
        )}
        {level === 'recall' &&
          drawn.map((s, i) => (
            <path key={`u${i}`} d={toPathD(recall ? recall.aligned[i] ?? s : s)} className={`stroke-user ${recall ? `st-${recall.strokes[i]}` : ''}`} />
          ))}
        {level === 'recall' &&
          recall &&
          recall.aligned.map((s, i) => (
            <text key={`n${i}`} x={s[0].x - 4} y={s[0].y - 3} className={`stroke-num-user st-${recall.strokes[i]}`}>
              {i + 1}
            </text>
          ))}
        {level !== 'recall' && finished?.gaveUp && glyph.strokes.map((d, i) => <path key={`a${i}`} d={d} className="stroke-ink" />)}
        {wrong && <path key={`wrong-${wrong.id}`} d={toPathD(wrong.pts)} className="stroke-wrong" />}
        {current && <path d={toPathD(current)} className="stroke-user" />}
      </svg>

      <p className={`pad-feedback tone-${feedback.tone}`} aria-live="polite">
        {feedback.text || ' '}
      </p>

      {recall && (
        <ul className="recall-list">
          {recall.strokes.map((s, i) => (
            <li key={i} className={`st-${s}`}>
              {t('write.recall.stroke', { n: i + 1 })}: {t(`write.recall.${s}` as Key)}
            </li>
          ))}
        </ul>
      )}

      {showModel && (
        <div className="model">
          <span className="model-label">{t('write.model')}</span>
          <StrokeAnimation text={char} size={120} />
          <Jp className="model-char">{char}</Jp>
        </div>
      )}

      <div className="pad-actions">
        {level === 'recall' && !finished && (
          <>
            <button className="btn" onClick={() => setDrawn((d) => d.slice(0, -1))} disabled={!drawn.length}>
              {t('write.undo')}
            </button>
            <button className="btn" onClick={() => setDrawn([])} disabled={!drawn.length}>
              {t('write.clear')}
            </button>
            <button className="btn btn-primary" onClick={check} disabled={!drawn.length}>
              {t('write.check')}
            </button>
          </>
        )}
        {!finished && (
          <button className="btn btn-quiet" onClick={giveUp}>
            {t('write.giveUp')}
          </button>
        )}
        {finished && !onComplete && (
          <button className="btn" onClick={retry}>
            {t('write.again')}
          </button>
        )}
      </div>
    </div>
  );
}
