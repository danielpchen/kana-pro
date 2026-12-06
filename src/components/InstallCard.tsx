import { useState, useSyncExternalStore } from 'react';
import { useI18n } from '../i18n';
import { installState, promptInstall, subscribeInstall } from '../lib/install';

/** Home-screen card offering to install the app; hidden once installed or where unsupported. */
export function InstallCard() {
  const { t } = useI18n();
  const state = useSyncExternalStore(subscribeInstall, installState);
  const [showSteps, setShowSteps] = useState(false);

  if (state === 'installed' || state === 'unavailable') return null;

  return (
    <section className="install-card">
      <div className="install-row">
        <span className="install-icon" aria-hidden="true">
          ⬇
        </span>
        <p>{t('install.desc')}</p>
        <button
          className="btn btn-primary"
          onClick={() => (state === 'prompt' ? void promptInstall() : setShowSteps((s) => !s))}
          aria-expanded={state === 'ios' ? showSteps : undefined}
        >
          {t('install.button')}
        </button>
      </div>
      {state === 'ios' && showSteps && (
        <div className="install-steps">
          <h3>{t('install.iosTitle')}</h3>
          <ol>
            <li>
              {t('install.iosStep1')} <ShareIcon />
            </li>
            <li>{t('install.iosStep2')}</li>
            <li>{t('install.iosStep3')}</li>
          </ol>
          <p className="muted small">{t('install.iosNote')}</p>
        </div>
      )}
    </section>
  );
}

/** The iOS share glyph: a box with an arrow pointing up. */
function ShareIcon() {
  return (
    <svg className="share-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
