import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import { CATEGORIES, ROWS, rowHasScript, type Item, type Row, type Script } from '../data/kana';
import { ScriptTabs, type ScriptChoice } from './ScriptTabs';
import { Jp } from './Jp';

export interface BaseSettings {
  script: ScriptChoice;
  rows: string[];
  length: number;
}

export const scriptsOf = (c: ScriptChoice): Script[] => (c === 'both' ? ['hira', 'kata'] : [c]);

export const DEFAULT_ROWS = ['a', 'ka', 'sa'];
/** Questions per session; 0 means every selected kana. */
const LENGTHS = [10, 20, 40, 0];

interface Props<S extends BaseSettings> {
  settings: S;
  update: (patch: Partial<S>) => void;
  /** Items the current settings would include. */
  pool: Item[];
  /** Restrict which items of a row count (Write skips multi-character kana). */
  itemFilter?: (i: Item) => boolean;
  children?: ReactNode;
  note?: ReactNode;
  onStart: () => void;
}

/** Shared settings screen for Read and Write: script, rows, length, plus mode-specific options. */
export function SessionSetup<S extends BaseSettings>({ settings, update, pool, itemFilter, children, note, onStart }: Props<S>) {
  const { t } = useI18n();
  const scripts = scriptsOf(settings.script);
  const usable = (row: Row) =>
    scripts.some((s) => rowHasScript(row, s)) &&
    (!itemFilter || row.cells.some((c) => c && scripts.some((s) => c[s] && itemFilter({ char: c[s]!, script: s, entry: c, row }))));

  const toggle = (id: string) =>
    update({ rows: settings.rows.includes(id) ? settings.rows.filter((r) => r !== id) : [...settings.rows, id] } as Partial<S>);

  return (
    <div className="setup">
      <Field label={t('setup.script')}>
        <ScriptTabs value={settings.script} onChange={(s) => update({ script: s } as Partial<S>)} allowBoth />
      </Field>

      <Field label={t('setup.rows')}>
        {CATEGORIES.map((cat) => {
          const rows = ROWS.filter((r) => r.category === cat && usable(r));
          if (!rows.length) return null;
          const ids = rows.map((r) => r.id);
          const allOn = ids.every((id) => settings.rows.includes(id));
          return (
            <div key={cat} className="row-group">
              <div className="row-group-head">
                <span>{t(`cat.${cat}`)}</span>
                <button
                  className="link"
                  onClick={() =>
                    update({
                      rows: allOn ? settings.rows.filter((r) => !ids.includes(r)) : [...new Set([...settings.rows, ...ids])],
                    } as Partial<S>)
                  }
                >
                  {allOn ? t('setup.none') : t('setup.all')}
                </button>
              </div>
              <div className="chips">
                {rows.map((row) => (
                  <button
                    key={row.id}
                    className={`chip ${settings.rows.includes(row.id) ? 'on' : ''}`}
                    aria-pressed={settings.rows.includes(row.id)}
                    onClick={() => toggle(row.id)}
                  >
                    <Jp>{rowLabel(row, scripts[0], itemFilter)}</Jp>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </Field>

      {children}

      <Field label={t('setup.length')}>
        <div className="segmented">
          {LENGTHS.map((n) => (
            <button key={n} className={settings.length === n ? 'active' : ''} onClick={() => update({ length: n } as Partial<S>)}>
              {n === 0 ? t('setup.lengthAll', { n: pool.length }) : n}
            </button>
          ))}
        </div>
      </Field>

      {note && <p className="hint">{note}</p>}

      <div className="start-bar">
        <span className="muted">{pool.length ? t('setup.selected', { n: pool.length }) : t('setup.empty')}</span>
        <button className="btn btn-primary btn-big" disabled={!pool.length} onClick={onStart}>
          {t('setup.start')}
        </button>
      </div>
    </div>
  );
}

function rowLabel(row: Row, script: Script, itemFilter?: (i: Item) => boolean): string {
  const chars = row.cells
    .filter((c) => c && c[script] && (!itemFilter || itemFilter({ char: c[script]!, script, entry: c, row })))
    .map((c) => c![script]!);
  if (row.category === 'extended' && chars.length > 4) return `${chars.slice(0, 3).join(' ')} …`;
  return chars.join(row.category === 'yoon' ? ' ' : '');
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      {children}
    </div>
  );
}
