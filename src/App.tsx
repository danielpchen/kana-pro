import { useEffect, useState } from 'react';
import { LANGS, useI18n } from './i18n';
import { ITEMS, isWritable } from './data/kana';
import { getBox, LEARNED_BOX, resetAll } from './lib/srs';
import { useProgress } from './lib/hooks';
import { Learn } from './modes/Learn';
import { Read } from './modes/Read';
import { Write } from './modes/Write';
import { Jp } from './components/Jp';
import { InstallCard } from './components/InstallCard';

type Route = 'home' | 'learn' | 'read' | 'write';
const ROUTES: Route[] = ['home', 'learn', 'read', 'write'];

function routeFromHash(): Route {
  const r = location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(r) ? r : 'home';
}

export function App() {
  const { t, lang, setLang } = useI18n();
  const [route, setRoute] = useState<Route>(routeFromHash);

  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">
          <Jp className="brand-mark">かな</Jp>
          <span className="brand-name">Kana Pro</span>
        </a>
        <nav className="nav">
          {(['learn', 'read', 'write'] as const).map((r) => (
            <a key={r} href={`#/${r}`} className={route === r ? 'active' : ''} aria-current={route === r ? 'page' : undefined}>
              {t(`nav.${r}`)}
            </a>
          ))}
        </nav>
        <label className="lang">
          <span className="sr-only">{t('lang.label')}</span>
          <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} aria-label={t('lang.label')}>
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
      </header>
      <main>
        {route === 'home' && <Home />}
        {route === 'learn' && <Learn />}
        {route === 'read' && <Read />}
        {route === 'write' && <Write />}
      </main>
    </div>
  );
}

function Home() {
  const { t } = useI18n();
  useProgress();
  const learned = (mode: 'read' | 'write', items = ITEMS) => items.filter((i) => getBox(mode, i.char) >= LEARNED_BOX).length;
  const writable = ITEMS.filter(isWritable);

  const cards = [
    { r: 'learn' as const, glyph: 'あ', desc: t('home.learn.desc') },
    { r: 'read' as const, glyph: 'カ', desc: t('home.read.desc'), n: learned('read'), total: ITEMS.length },
    { r: 'write' as const, glyph: 'さ', desc: t('home.write.desc'), n: learned('write', writable), total: writable.length },
  ];

  return (
    <div className="page home">
      <p className="tagline">{t('app.tagline')}</p>
      <div className="mode-cards">
        {cards.map((c) => (
          <a key={c.r} href={`#/${c.r}`} className={`mode-card mode-${c.r}`}>
            <Jp className="mode-glyph">{c.glyph}</Jp>
            <div>
              <h2>{t(`nav.${c.r}`)}</h2>
              <p>{c.desc}</p>
              {c.total !== undefined && (
                <div className="mode-progress">
                  <div className="progress">
                    <div className="progress-fill" style={{ width: `${(c.n! / c.total) * 100}%` }} />
                  </div>
                  <span className="muted small">{t('home.learned', { n: c.n!, total: c.total })}</span>
                </div>
              )}
            </div>
          </a>
        ))}
      </div>
      <InstallCard />
      <footer className="footer">
        <p className="muted small">{t('home.storageNote')}</p>
        <button
          className="btn btn-quiet small"
          onClick={() => {
            if (confirm(t('home.resetConfirm'))) resetAll();
          }}
        >
          {t('home.reset')}
        </button>
        <p className="muted small">{t('home.credits')}</p>
      </footer>
    </div>
  );
}
