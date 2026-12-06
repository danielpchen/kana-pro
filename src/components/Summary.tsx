import { useI18n } from '../i18n';
import { ITEM_BY_CHAR } from '../data/kana';
import { Jp } from './Jp';

export function Summary({
  right,
  total,
  missed,
  onRetryMissed,
  onAgain,
  onBack,
}: {
  right: number;
  total: number;
  missed: string[];
  onRetryMissed: () => void;
  onAgain: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const pct = total ? Math.round((right / total) * 100) : 0;
  return (
    <div className="summary">
      <h2>{t('summary.title')}</h2>
      <div className="score-ring" style={{ ['--pct' as string]: pct }}>
        <span>{pct}%</span>
      </div>
      <p>{t('summary.score', { n: right, total })}</p>
      {missed.length ? (
        <>
          <h3>{t('summary.missed')}</h3>
          <div className="missed">
            {missed.map((c) => (
              <div key={c} className="missed-item">
                <Jp className="missed-kana">{c}</Jp>
                <span className="muted">{ITEM_BY_CHAR.get(c)?.entry.romaji[0]}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="good">{t('summary.perfect')}</p>
      )}
      <div className="summary-actions">
        {missed.length > 0 && (
          <button className="btn btn-primary" onClick={onRetryMissed}>
            {t('summary.retryMissed')}
          </button>
        )}
        <button className={`btn ${missed.length ? '' : 'btn-primary'}`} onClick={onAgain}>
          {t('summary.again')}
        </button>
        <button className="btn btn-quiet" onClick={onBack}>
          {t('summary.back')}
        </button>
      </div>
    </div>
  );
}

export function ProgressBar({ pos, length, onQuit }: { pos: number; length: number; onQuit: () => void }) {
  const { t } = useI18n();
  return (
    <div className="quiz-top">
      <button className="btn btn-quiet" onClick={onQuit}>
        ✕ {t('quiz.quit')}
      </button>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={length} aria-valuenow={pos}>
        <div className="progress-fill" style={{ width: `${(pos / Math.max(length, 1)) * 100}%` }} />
      </div>
      <span className="muted small">
        {Math.min(pos + 1, length)} / {length}
      </span>
    </div>
  );
}
