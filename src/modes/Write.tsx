import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { ITEM_BY_CHAR, itemsFor, isWritable, promptRomaji, type Item } from '../data/kana';
import { speak } from '../lib/audio';
import { grade, pickSession } from '../lib/srs';
import { useCanSpeak, usePersistent } from '../lib/hooks';
import { useSession } from '../lib/session';
import { DEFAULT_ROWS, Field, scriptsOf, SessionSetup, type BaseSettings } from '../components/SessionSetup';
import { ProgressBar, Summary } from '../components/Summary';
import { WritingPad, type PadResult, type WriteLevel } from '../components/WritingPad';

/** Trace lives in Learn; Write offers only these. */
const LEVELS = ['guided', 'recall'] as const;

interface WriteSettings extends BaseSettings {
  level: WriteLevel;
}

export function Write() {
  const { t } = useI18n();
  const [settings, update] = usePersistent<WriteSettings>('write', { script: 'hira', rows: DEFAULT_ROWS, length: 10, level: 'guided' });
  const [session, setSession] = useState<{ chars: string[]; id: number } | null>(null);
  // Settings saved before Trace was removed from Write.
  const level: WriteLevel = settings.level === 'trace' ? 'guided' : settings.level;

  const pool = useMemo(
    () => itemsFor(settings.rows, scriptsOf(settings.script)).filter(isWritable),
    [settings.rows, settings.script],
  );

  const start = (chars?: string[]) =>
    setSession({ chars: chars ?? pickSession('write', pool.map((i) => i.char), settings.length), id: Date.now() });

  if (session) {
    return (
      <WriteSession key={session.id} chars={session.chars} level={level} onRestart={start} onExit={() => setSession(null)} />
    );
  }

  return (
    <div className="page">
      <SessionSetup
        settings={settings}
        update={update}
        pool={pool}
        itemFilter={isWritable}
        onStart={() => start()}
        note={
          <>
            {t('setup.writeNote')} {t('write.deviceHint')}
          </>
        }
      >
        <Field label={t('setup.level')}>
          <div className="options-list">
            {LEVELS.map((l) => (
              <label key={l} className={`option ${level === l ? 'on' : ''}`}>
                <input type="radio" name="level" checked={level === l} onChange={() => update({ level: l })} />
                <span>
                  <strong>{t(`write.level.${l}`)}</strong>
                  <span className="muted small option-desc">{t(`write.level.${l}.desc`)}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>
      </SessionSetup>
    </div>
  );
}

function WriteSession({
  chars,
  level,
  onRestart,
  onExit,
}: {
  chars: string[];
  level: WriteLevel;
  onRestart: (chars?: string[]) => void;
  onExit: () => void;
}) {
  const s = useSession(chars);

  if (s.done) {
    return (
      <div className="page">
        <Summary
          right={s.right}
          total={s.total}
          missed={s.missed}
          onRetryMissed={() => onRestart(s.missed)}
          onAgain={() => onRestart()}
          onBack={onExit}
        />
      </div>
    );
  }

  return (
    <div className="page quiz">
      <ProgressBar pos={s.pos} length={s.length} onQuit={onExit} />
      <WriteCard
        key={s.pos}
        item={ITEM_BY_CHAR.get(s.current)!}
        level={level}
        onResult={(r) => {
          // Tracing is practice: it shouldn't count as knowing the kana.
          if (s.isFirstTry) grade('write', s.current, r.correct);
          return s.answer(r.correct);
        }}
        onNext={s.next}
      />
    </div>
  );
}

function WriteCard({
  item,
  level,
  onResult,
  onNext,
}: {
  item: Item;
  level: WriteLevel;
  onResult: (r: PadResult) => boolean;
  onNext: () => void;
}) {
  const { t } = useI18n();
  const voice = useCanSpeak();
  const [result, setResult] = useState<{ r: PadResult; comesBack: boolean } | null>(null);

  useEffect(() => {
    if (voice) speak(item.char);
  }, [voice, item.char]);

  useEffect(() => {
    if (!result) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [result, onNext]);

  return (
    <div className="card write-card">
      <p className="question">{t('write.prompt', { script: t(`script.${item.script}`) })}</p>
      <div className="write-prompt">
        <span className={`script-badge ${item.script}`}>{t(`script.${item.script}`)}</span>
        <span className="prompt-romaji">{promptRomaji(item.entry)}</span>
        {voice && (
          <button className="btn btn-quiet" onClick={() => speak(item.char)} aria-label={t('quiz.replay')}>
            🔊
          </button>
        )}
      </div>
      <WritingPad char={item.char} level={level} onComplete={(r) => setResult({ r, comesBack: onResult(r) })} />
      {result && (
        <div className={`feedback ${result.r.correct ? 'good' : 'bad'}`}>
          {result.comesBack && <p className="muted small">{t('quiz.comesBack')}</p>}
          <button className="btn btn-primary btn-big" onClick={onNext} autoFocus>
            {t('quiz.next')} ↵
          </button>
        </div>
      )}
    </div>
  );
}
