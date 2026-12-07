import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import {
  CATEGORIES,
  ITEM_BY_CHAR,
  ITEMS,
  counterpart,
  isWritable,
  rowHasScript,
  ROWS,
  TRADITIONAL_FORM,
  type Item,
  type Script,
} from '../data/kana';
import { speak } from '../lib/audio';
import { getBox, MAX_BOX } from '../lib/srs';
import { useCanSpeak, usePersistent, useProgress } from '../lib/hooks';
import { StrokeAnimation, strokeCount } from '../components/StrokeAnimation';
import { WritingPad } from '../components/WritingPad';
import { Jp } from '../components/Jp';
import { ScriptTabs } from '../components/ScriptTabs';

export function Learn() {
  const { t } = useI18n();
  const [settings, setSettings] = usePersistent<{ script: Script }>('learn', { script: 'hira' });
  const [open, setOpen] = useState<string | null>(null);
  useProgress();
  const script = settings.script;

  const visible = useMemo(() => ITEMS.filter((i) => i.script === script), [script]);

  // The open kana gets a history entry of its own, so the phone's back gesture
  // closes it instead of leaving Learn. Moving between kana reuses the entry.
  const isOpen = open !== null;
  useEffect(() => {
    if (isOpen && !history.state?.kanaSheet) history.pushState({ kanaSheet: true }, '');
  }, [isOpen]);
  useEffect(() => {
    const onPop = () => {
      if (!history.state?.kanaSheet) setOpen(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Closing by button goes back through history too, so no stale entry is left behind.
  const close = () => (history.state?.kanaSheet ? history.back() : setOpen(null));

  return (
    <div className="page">
      <ScriptTabs value={script} onChange={(s) => setSettings({ script: s as Script })} />
      <p className="lede">{t('learn.intro')}</p>
      {CATEGORIES.map((cat) => {
        const rows = ROWS.filter((r) => r.category === cat && rowHasScript(r, script));
        if (!rows.length) return null;
        const cols = rows[0].cols;
        return (
          <section key={cat} className="chart-section">
            <h2>{t(`cat.${cat}`)}</h2>
            <div className={`chart cols-${cols}`}>
              {rows.flatMap((row) =>
                row.cells.map((cell, i) => {
                  const char = cell?.[script];
                  if (!char) return <div key={`${row.id}${i}`} className="cell cell-empty" />;
                  return (
                    <button key={char} className="cell" onClick={() => setOpen(char)}>
                      <Jp className="cell-kana">{char}</Jp>
                      <span className="cell-romaji">{cell.romaji[0]}</span>
                      <MasteryBars char={char} />
                    </button>
                  );
                }),
              )}
            </div>
          </section>
        );
      })}
      <p className="hint">{t('learn.legend')}</p>
      {open && <KanaDetail char={open} list={visible} onNavigate={setOpen} onClose={close} />}
    </div>
  );
}

function MasteryBars({ char }: { char: string }) {
  const r = getBox('read', char) / MAX_BOX;
  const w = getBox('write', char) / MAX_BOX;
  const writable = isWritable(ITEM_BY_CHAR.get(char)!);
  return (
    <span className="bars" aria-hidden="true">
      <span className="bar">
        <span className="bar-fill read" style={{ width: `${r * 100}%` }} />
      </span>
      {writable && (
        <span className="bar">
          <span className="bar-fill write" style={{ width: `${w * 100}%` }} />
        </span>
      )}
    </span>
  );
}

function KanaDetail({
  char,
  list,
  onNavigate,
  onClose,
}: {
  char: string;
  list: Item[];
  onNavigate: (c: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const voice = useCanSpeak();
  const item = ITEM_BY_CHAR.get(char)!;
  const [play, setPlay] = useState(0);
  const [trying, setTrying] = useState(false);
  const idx = list.findIndex((i) => i.char === char);
  const prev = list[idx - 1];
  const next = list[idx + 1];
  const other = counterpart(item);

  useEffect(() => {
    setTrying(false);
    setPlay((p) => p + 1);
  }, [char]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && prev) onNavigate(prev.char);
      if (e.key === 'ArrowRight' && next) onNavigate(next.char);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, onClose, onNavigate]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={char} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <button className="btn btn-quiet" onClick={() => prev && onNavigate(prev.char)} disabled={!prev} aria-label={t('learn.prev')}>
            ‹
          </button>
          <div className="sheet-title">
            <Jp className="detail-kana">{char}</Jp>
            <span className="detail-romaji">{item.entry.romaji.join(' / ')}</span>
          </div>
          <button className="btn btn-quiet" onClick={() => next && onNavigate(next.char)} disabled={!next} aria-label={t('learn.next')}>
            ›
          </button>
          <button className="btn sheet-done" onClick={onClose}>
            {t('learn.done')}
          </button>
        </div>

        <div className="detail-grid">
          <section>
            <StrokeAnimation text={char} playKey={play} size={[...char].length > 1 ? 130 : 170} />
            <div className="row-actions">
              <span className="muted">{t('learn.strokes', { n: strokeCount(char) })}</span>
              <button className="btn" onClick={() => setPlay((p) => p + 1)}>
                ↻ {t('learn.replay')}
              </button>
            </div>
          </section>

          <section>
            <h3>{t('learn.sound')}</h3>
            <div className="row-actions">
              <span className="big-romaji">{item.entry.romaji[0]}</span>
              {voice ? (
                <button className="btn" onClick={() => speak(char)}>
                  🔊 {t('learn.play')}
                </button>
              ) : (
                <span className="muted small">{t('learn.noSound')}</span>
              )}
            </div>

            <h3>{t('learn.origin')}</h3>
            <Origin item={item} />

            {other && (
              <>
                <h3>{t('learn.counterpart', { script: t(`script.${other.script}`) })}</h3>
                <button className="counterpart" onClick={() => onNavigate(other.char)}>
                  <Jp>{other.char}</Jp>
                </button>
              </>
            )}
          </section>
        </div>

        {isWritable(item) && (
          <section className="try">
            {trying ? (
              <WritingPad char={char} level="trace" />
            ) : (
              <button className="btn btn-primary" onClick={() => setTrying(true)}>
                ✍️ {t('learn.tryWriting')}
              </button>
            )}
          </section>
        )}

        <button className="btn sheet-done sheet-done-bottom" onClick={onClose}>
          {t('learn.done')}
        </button>
      </div>
    </div>
  );
}

function Origin({ item }: { item: Item }) {
  const { t, lang } = useI18n();
  const chars = [...item.char];
  const kanji = item.script === 'hira' ? item.entry.originHira : item.entry.originKata;

  if (chars.length > 1) {
    const key = item.row.category === 'extended' ? 'learn.originExt' : 'learn.originYoon';
    return <p>{t(key, { b: chars[0], s: chars[1] })}</p>;
  }

  const decomposed = [...item.char.normalize('NFD')];
  if (decomposed.length > 1) {
    const key = decomposed[1] === '゚' ? 'learn.originHandakuten' : 'learn.originDakuten';
    return <p>{t(key, { b: decomposed[0] })}</p>;
  }

  if (!kanji) return <p>{t('learn.originUnknown', { c: item.char })}</p>;
  const trad = lang === 'zh-Hant' ? TRADITIONAL_FORM[kanji] : undefined;
  return (
    <>
      <div className="origin-visual">
        <Jp className="origin-kanji">{kanji}</Jp>
        <span className="origin-arrow">→</span>
        <Jp className="origin-kana">{item.char}</Jp>
        {trad && <span className="muted small">（{trad}）</span>}
      </div>
      <p>{t(item.script === 'hira' ? 'learn.originHira' : 'learn.originKata', { c: item.char, k: kanji })}</p>
    </>
  );
}
