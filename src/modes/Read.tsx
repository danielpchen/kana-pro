import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useI18n } from '../i18n';
import { counterpart, ITEM_BY_CHAR, itemsFor, promptRomaji, type Item } from '../data/kana';
import { speak } from '../lib/audio';
import { grade, pickSession } from '../lib/srs';
import { useCanSpeak, usePersistent } from '../lib/hooks';
import { useSession } from '../lib/session';
import { pickOptions } from '../lib/quiz';
import { checkRomaji } from '../lib/romaji';
import { DEFAULT_ROWS, Field, scriptsOf, SessionSetup, type BaseSettings } from '../components/SessionSetup';
import { ProgressBar, Summary } from '../components/Summary';
import { Jp } from '../components/Jp';

type QType = 'type' | 'choice' | 'listen' | 'match' | 'flash';
const QTYPES: QType[] = ['choice', 'type', 'listen', 'match', 'flash'];

interface ReadSettings extends BaseSettings {
  type: QType;
}

export function Read() {
  const { t } = useI18n();
  const voice = useCanSpeak();
  const [settings, update] = usePersistent<ReadSettings>('read', { script: 'hira', rows: DEFAULT_ROWS, length: 20, type: 'choice' });
  const [session, setSession] = useState<{ chars: string[]; id: number } | null>(null);

  const pool = useMemo(() => {
    const items = itemsFor(settings.rows, scriptsOf(settings.script));
    return settings.type === 'match' ? items.filter((i) => counterpart(i)) : items;
  }, [settings.rows, settings.script, settings.type]);

  const start = (chars?: string[]) =>
    setSession({
      chars: chars ?? pickSession('read', pool.map((i) => i.char), settings.length),
      id: Date.now(),
    });

  if (session) {
    return (
      <ReadSession
        key={session.id}
        chars={session.chars}
        type={settings.type}
        pool={pool}
        onRestart={start}
        onExit={() => setSession(null)}
      />
    );
  }

  return (
    <div className="page">
      <SessionSetup
        settings={settings}
        update={update}
        pool={pool}
        onStart={() => start()}
        note={settings.type === 'listen' && !voice ? t('setup.noAudio') : undefined}
      >
        <Field label={t('setup.answerWith')}>
          <div className="options-list">
            {QTYPES.map((q) => (
              <label key={q} className={`option ${settings.type === q ? 'on' : ''}`}>
                <input type="radio" name="qtype" checked={settings.type === q} onChange={() => update({ type: q })} />
                {t(`read.type.${q}`)}
              </label>
            ))}
          </div>
        </Field>
      </SessionSetup>
    </div>
  );
}

function ReadSession({
  chars,
  type,
  pool,
  onRestart,
  onExit,
}: {
  chars: string[];
  type: QType;
  pool: Item[];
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

  const item = ITEM_BY_CHAR.get(s.current)!;
  return (
    <div className="page quiz">
      <ProgressBar pos={s.pos} length={s.length} onQuit={onExit} />
      <Card
        key={s.pos}
        item={item}
        type={type}
        pool={pool}
        onAnswer={(correct) => {
          if (s.isFirstTry) grade('read', item.char, correct);
          return s.answer(correct);
        }}
        onNext={s.next}
      />
    </div>
  );
}

interface Answered {
  correct: boolean;
  comesBack: boolean;
  picked?: string;
}

function Card({
  item,
  type,
  pool,
  onAnswer,
  onNext,
}: {
  item: Item;
  type: QType;
  pool: Item[];
  onAnswer: (correct: boolean) => boolean;
  onNext: () => void;
}) {
  const { t } = useI18n();
  const voice = useCanSpeak();
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [revealed, setRevealed] = useState(false); // flashcards
  const [typed, setTyped] = useState('');
  const nextRef = useRef<HTMLButtonElement>(null);

  // What the learner picks from, in which script.
  const target = type === 'match' ? counterpart(item)! : item;
  const options = useMemo(
    () =>
      type === 'choice'
        ? pickOptions(item, pool, { distinct: (i) => i.entry.romaji[0] })
        : type === 'listen' || type === 'match'
          ? pickOptions(target, pool.map((p) => (type === 'match' ? counterpart(p) ?? p : p)))
          : [],
    // One set of options per card (the card is re-keyed for each question).
    [],
  );

  useEffect(() => {
    if (type === 'listen' && voice) speak(item.char);
  }, [type, voice, item.char]);

  function submit(correct: boolean, picked?: string) {
    if (answered) return;
    const comesBack = onAnswer(correct);
    setAnswered({ correct, comesBack, picked });
    if (voice && type !== 'listen') speak(item.char);
  }

  useEffect(() => {
    if (answered) nextRef.current?.focus();
  }, [answered]);

  // Keyboard: 1–4 choose an option; Enter/Space continue; flashcards use Space then 1/2.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (type === 'flash' && !answered) {
        if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault();
          setRevealed(true);
          if (voice) speak(item.char);
        } else if (revealed && (e.key === '1' || e.key === '2')) {
          const correct = e.key === '1';
          onAnswer(correct);
          onNext();
        }
        return;
      }
      if (!answered && options.length) {
        const n = Number(e.key);
        if (n >= 1 && n <= options.length) {
          const o = options[n - 1];
          submit(o.char === target.char, o.char);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const prompt = (() => {
    if (type === 'listen') {
      return voice ? (
        <button className="btn btn-sound" onClick={() => speak(item.char)} aria-label={t('quiz.replay')}>
          🔊
        </button>
      ) : (
        <span className="prompt-romaji">{promptRomaji(item.entry)}</span>
      );
    }
    return <Jp className="prompt-kana">{item.char}</Jp>;
  })();

  const question =
    type === 'listen'
      ? t('quiz.whichKana')
      : type === 'match'
        ? t('quiz.findPair', { script: t(`script.${target.script}`) })
        : t('quiz.howRead');

  function onType(e: FormEvent) {
    e.preventDefault();
    if (!typed.trim()) return;
    submit(checkRomaji(item.entry, typed), typed);
  }

  if (type === 'flash') {
    return (
      <div className="card">
        <p className="question">{t('quiz.howRead')}</p>
        <div className="prompt">{prompt}</div>
        {!revealed ? (
          <button
            className="btn btn-primary btn-big"
            autoFocus
            onClick={() => {
              setRevealed(true);
              if (voice) speak(item.char);
            }}
          >
            {t('quiz.reveal')}
          </button>
        ) : (
          <>
            <Reveal item={item} />
            <div className="flash-actions">
              <button
                className="btn btn-bad btn-big"
                onClick={() => {
                  onAnswer(false);
                  onNext();
                }}
              >
                {t('quiz.didnt')} <kbd>2</kbd>
              </button>
              <button
                className="btn btn-good btn-big"
                onClick={() => {
                  onAnswer(true);
                  onNext();
                }}
              >
                {t('quiz.knew')} <kbd>1</kbd>
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      <p className="question">{question}</p>
      <div className="prompt">{prompt}</div>

      {type === 'type' && (
        <form onSubmit={onType} className="type-form">
          <input
            className={`type-input ${answered ? (answered.correct ? 'good' : 'bad') : ''}`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t('quiz.typeHere')}
            autoFocus
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            lang="en"
            readOnly={!!answered}
            aria-label={t('quiz.typeHere')}
          />
          {!answered && (
            <button className="btn btn-primary" type="submit" disabled={!typed.trim()}>
              {t('quiz.check')}
            </button>
          )}
        </form>
      )}

      {options.length > 0 && (
        <div className={`choices ${type === 'choice' ? 'choices-romaji' : 'choices-kana'}`}>
          {options.map((o, i) => {
            const isRight = o.char === target.char;
            const state = answered ? (isRight ? 'right' : answered.picked === o.char ? 'wrong' : 'dim') : '';
            return (
              <button key={o.char} className={`choice ${state}`} disabled={!!answered} onClick={() => submit(isRight, o.char)}>
                <kbd>{i + 1}</kbd>
                {type === 'choice' ? <span>{o.entry.romaji[0]}</span> : <Jp>{o.char}</Jp>}
              </button>
            );
          })}
        </div>
      )}

      {answered && (
        <div className={`feedback ${answered.correct ? 'good' : 'bad'}`} aria-live="polite">
          <strong>{answered.correct ? t('quiz.correct') : t('quiz.wrong', { a: answerText(item, type) })}</strong>
          <Reveal item={item} />
          {answered.comesBack && <p className="muted small">{t('quiz.comesBack')}</p>}
          <button ref={nextRef} className="btn btn-primary btn-big" onClick={onNext}>
            {t('quiz.next')} ↵
          </button>
        </div>
      )}
    </div>
  );
}

function answerText(item: Item, type: QType): string {
  if (type === 'listen') return item.char;
  if (type === 'match') return counterpart(item)!.char;
  return item.entry.romaji[0];
}

function Reveal({ item }: { item: Item }) {
  const voice = useCanSpeak();
  const other = counterpart(item);
  return (
    <div className="reveal">
      <Jp className="reveal-kana">{item.char}</Jp>
      {other && <Jp className="reveal-other">{other.char}</Jp>}
      <span className="reveal-romaji">{item.entry.romaji.join(' / ')}</span>
      {voice && (
        <button className="btn btn-quiet" onClick={() => speak(item.char)} aria-label="🔊">
          🔊
        </button>
      )}
    </div>
  );
}
