import { useI18n } from '../i18n';

export type ScriptChoice = 'hira' | 'kata' | 'both';

export function ScriptTabs({
  value,
  onChange,
  allowBoth = false,
}: {
  value: ScriptChoice;
  onChange: (v: ScriptChoice) => void;
  allowBoth?: boolean;
}) {
  const { t } = useI18n();
  const opts: ScriptChoice[] = allowBoth ? ['hira', 'kata', 'both'] : ['hira', 'kata'];
  return (
    <div className="segmented" role="tablist">
      {opts.map((o) => (
        <button key={o} role="tab" aria-selected={value === o} className={value === o ? 'active' : ''} onClick={() => onChange(o)}>
          {t(`script.${o}`)}
        </button>
      ))}
    </div>
  );
}
