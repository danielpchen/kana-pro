import { useMemo } from 'react';
import { svgPathProperties } from 'svg-path-properties';
import { glyphFor, VIEW } from '../lib/strokes';

interface Props {
  /** One or more kana; each gets its own box (きゃ → き + ゃ). */
  text: string;
  /** Change to restart the animation. */
  playKey?: number;
  size?: number;
  numbers?: boolean;
  className?: string;
}

const lengths = new Map<string, number>();
function strokeLen(d: string) {
  let l = lengths.get(d);
  if (l === undefined) {
    l = new svgPathProperties(d).getTotalLength();
    lengths.set(d, l);
  }
  return l;
}

/** KanjiVG stroke-order animation: strokes draw in sequence, numbered. */
export function StrokeAnimation({ text, playKey = 0, size = 160, numbers = true, className }: Props) {
  const chars = [...text];
  const timeline = useMemo(() => {
    let t = 0.2;
    return chars.map((c) => {
      const g = glyphFor(c);
      if (!g) return null;
      const strokes = g.strokes.map((d, i) => {
        const dur = 0.25 + strokeLen(d) / 110;
        const s = { d, delay: t, dur, label: g.labels[i] };
        t += dur + 0.15;
        return s;
      });
      return strokes;
    });
  }, [text]);

  return (
    <div className={`stroke-anim ${className ?? ''}`} key={playKey} aria-hidden="true">
      {timeline.map((strokes, ci) => (
        <svg key={ci} viewBox={`0 0 ${VIEW} ${VIEW}`} width={size} height={size} className="glyph-box">
          <GridLines />
          {strokes?.map((s, i) => (
            <path key={`g${i}`} d={s.d} className="stroke-ghost" />
          ))}
          {strokes?.map((s, i) => (
            <path
              key={i}
              d={s.d}
              pathLength={1}
              className="stroke-draw"
              style={{ animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }}
            />
          ))}
          {numbers &&
            strokes?.map(
              (s, i) =>
                s.label && (
                  <text key={`n${i}`} x={s.label[0]} y={s.label[1]} className="stroke-num" style={{ animationDelay: `${s.delay}s` }}>
                    {i + 1}
                  </text>
                ),
            )}
        </svg>
      ))}
    </div>
  );
}

export function GridLines() {
  return (
    <g className="grid">
      <rect x={0.5} y={0.5} width={VIEW - 1} height={VIEW - 1} rx={4} />
      <line x1={VIEW / 2} y1={2} x2={VIEW / 2} y2={VIEW - 2} />
      <line x1={2} y1={VIEW / 2} x2={VIEW - 2} y2={VIEW / 2} />
    </g>
  );
}

export function strokeCount(text: string): number {
  return [...text].reduce((n, c) => n + (glyphFor(c)?.strokes.length ?? 0), 0);
}
