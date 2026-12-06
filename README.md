# Kana Pro

A web app (installable on phones as a PWA) for learning hiragana and katakana, in Traditional Chinese, English and Japanese.

- **Learn**: kana charts; for each kana, a stroke-order animation, its sound, the kanji it came from, the same sound in the other script, and a tracing pad.
- **Read**: flashcard drills. Answer by picking the romaji, typing it (Hepburn and Kunrei spellings both accepted, as is kana typed on a Japanese keyboard), hearing the sound and picking the kana, matching hiragana to katakana, or grading yourself on a flashcard.
- **Write**: write kana on a grid at three levels: *trace*, *guided* (each stroke checked as you draw it), and *from memory* (the whole kana checked at the end).

Progress uses a simple spaced-repetition system, tracked separately for reading and writing, and is saved in the browser (`localStorage`).

## Running

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests, including the handwriting-matcher tuning tests
npm run build      # type-check + production build into dist/ (with service worker)
```

Regenerate data or icons (rarely needed):

```bash
npm run strokes             # re-download KanjiVG stroke data → src/data/strokes.json
npx pwa-assets-generator    # PNG app icons from public/favicon.svg
```

## Hosting

The build is a static site with relative paths, so `dist/` works at a domain root or in a subfolder. Page links use `#` URLs, so the host needs no rewrite rules.

**GitHub Pages** (set up in `.github/workflows/deploy.yml`):

1. In the repo, go to Settings → Pages → Build and deployment → Source and choose **GitHub Actions**.
2. Push to `main`. The workflow runs the tests, builds, and deploys to `https://<user>.github.io/<repo>/`.

Any other static host also works (Cloudflare Pages, Netlify, Vercel): set the build command to `npm run build` and the output directory to `dist`. Installing as an app needs HTTPS, which all of these provide.

**Installing:** the home screen shows an *Install app* card.

- **Chrome/Edge (Android, desktop):** the card's button opens the browser's install dialog.
- **iPhone/iPad:** the card shows the Share → *Add to Home Screen* steps, because iOS has no install prompt.
- **Already installed, or unsupported browser:** the card is hidden.

## How handwriting checking works

No general handwriting recognition is used. The app always knows which kana you were asked to write, so `src/lib/strokes.ts` compares each stroke you draw with the matching stroke from [KanjiVG](https://kanjivg.tagaini.net/):

1. Both strokes are resampled to 32 evenly spaced points.
2. **Position**: the average distance between matching points.
3. **Shape**: the same distance after scaling each stroke to unit size.
4. **Direction**: comparing the forward and reversed distances. This is what tells ソ from ン and シ from ツ.
5. If the stroke fits a different stroke that hasn't been written yet, it's reported as wrong stroke order.

In *from memory* mode the whole drawing is first scaled and centred onto the template. As a last check, the drawing is scored against every other kana with the same number of strokes. If one of them fits clearly better (for example ね written when ぬ was asked for), the answer is marked wrong and that kana is named.

The thresholds in `TOLERANCE` were tuned in `strokes.test.ts` on generated handwriting with wobble, offsets, resized strokes, stretching and rotation:

- About 99% of messy but correct drawings are accepted.
- 0 of 4,456 pairs of different kana are accepted as each other.

Real handwriting may need further tuning.

## Project layout

```
src/data/kana.ts        kana table: rows, romaji spellings, origin kanji, look-alike pairs
src/data/strokes.json   KanjiVG stroke paths (generated)
src/lib/strokes.ts      stroke geometry and matching
src/lib/srs.ts          spaced repetition (boxes 0–5)
src/lib/romaji.ts       typed-answer checking
src/lib/audio.ts        Japanese text-to-speech
src/i18n/               en / ja / zh-Hant strings
src/modes/              Learn, Read, Write screens
src/components/         writing pad, stroke animation, session setup, summary
```

## Licences and credits

- **Stroke data**: KanjiVG © Ulrich Apel and contributors, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). `src/data/strokes.json` and `public/favicon.svg` are adapted from it and are under the same licence. The app shows this credit on the home screen; keep it there.
- **Font**: Klee One, SIL Open Font License 1.1 (via `@fontsource/klee-one`).

## Known gaps and next steps

- **Audio** uses the browser's built-in Japanese voice, so quality varies by device and some browsers have none. In that case the app shows romaji instead of playing sound. To use recorded audio, change `speak()` in `src/lib/audio.ts`; the audio must be licensed for distribution.
- **Speech input** for Read mode is not built. Browser speech recognition works poorly on single syllables; see the design notes.
- **Origin kanji** follow commonly cited tables; ン's origin is shown as uncertain. Have a native speaker or teacher review the data and the Japanese / Traditional Chinese text.
- **Writing practice** covers single characters only. Contracted sounds (きゃ) and two-character katakana (ファ) appear in Learn and Read but not in Write.
