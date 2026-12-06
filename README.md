# Kana Pro

A web app (installable on phones as a PWA) for learning hiragana and katakana, in Traditional Chinese and English.

- **Learn**: kana charts; for each kana, a stroke-order animation, its sound, the kanji it came from, the same sound in the other script, and a tracing pad.
- **Read**: flashcard drills. Answer by picking the romaji, typing it (Hepburn and Kunrei spellings both accepted, as is kana typed on a Japanese keyboard), hearing the sound and picking the kana, matching hiragana to katakana, or grading yourself on a flashcard.
- **Write**: write kana on a grid at two levels: *guided* (each stroke checked as you draw it) and *from memory* (the whole kana checked at the end). Tracing is in Learn. Only whether the kana is recognisable counts; stroke order, direction and where a stroke starts are never marked wrong.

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

No general handwriting recognition is used. The app always knows which kana you were asked to write, so `src/lib/strokes.ts` compares your drawing with that kana's strokes from [KanjiVG](https://kanjivg.tagaini.net/). It checks only whether the result is recognisable. Stroke order, stroke direction and where a stroke starts (a ゜ can be drawn either way round) don't matter.

The main measure is the *chamfer distance*: for each point of one shape, the distance to the nearest point of the other, averaged both ways. It looks only at where the ink is, not how it got there.

**Guided** (and tracing in Learn) checks one stroke at a time. A stroke is accepted if it matches any stroke not yet written:

- **Position**: chamfer distance to the model stroke.
- **Length**: roughly the same as the model stroke.
- **Shape**: both strokes are scaled to unit size and compared point by point, in whichever direction fits better. Loops such as ゜ are compared as point sets, so they can start anywhere.

**From memory** checks the whole drawing at the end:

1. The drawing is fitted onto the model: scaled and moved, with a little stretch allowed.
2. **Coverage**: every model stroke must have ink near it. Each stroke may first slide a few units toward the ink, since strokes drift independently, and dots and ticks get a larger allowance.
3. **゛/゜**: small strokes where the mark goes are read as ゛ (ticks) or ゜ (a loop), and must match the kana. ば for ぱ, or a missing ゛, is wrong.
4. **Stray ink**: no stroke may be far from the model.
5. **Lookalikes**: the drawing is also fitted onto every other kana. If one fits clearly better (ね written when ぬ was asked for), the answer is wrong. へ and ヘ are drawn the same, so either is accepted for the other.

The thresholds (`TOLERANCE`, `RECALL`) were tuned on generated handwriting (`handwriting.fixtures.ts`): wobble, shifted and resized strokes, stretching, rotation, random stroke order, reversed strokes and strokes joined without lifting the pen. From `strokes.test.ts`:

- **Careful writing:** 100% of 143 kana accepted.
- **Hurried writing:** about 96% accepted.
- **Small, off-centre writing** (wobble as large as at full size): about 97% accepted.
- **A forgotten stroke:** caught in 112 of 115 cases.
- **Wrong kana:** 4 of 20,300 pairs of different kana accepted as each other.

When a drawing is rejected, the app doesn't guess at the reason; it shows the model to compare with.

Real handwriting may need further tuning.

## Project layout

```
src/data/kana.ts        kana table: rows, romaji spellings, origin kanji, look-alike pairs
src/data/strokes.json   KanjiVG stroke paths (generated)
src/lib/strokes.ts      stroke geometry and matching
src/lib/srs.ts          spaced repetition (boxes 0–5)
src/lib/romaji.ts       typed-answer checking
src/lib/audio.ts        Japanese text-to-speech
src/i18n/               en / zh-Hant strings
src/modes/              Learn, Read, Write screens
src/components/         writing pad, stroke animation, session setup, summary
```

## Licences and credits

- **Stroke data**: KanjiVG © Ulrich Apel and contributors, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). `src/data/strokes.json` and `public/favicon.svg` are adapted from it and are under the same licence. The app shows this credit on the home screen; keep it there.
- **Font**: Klee One, SIL Open Font License 1.1 (via `@fontsource/klee-one`).

## Known gaps and next steps

- **Audio** uses the browser's built-in Japanese voice, so quality varies by device and some browsers have none. In that case the app shows romaji instead of playing sound. To use recorded audio, change `speak()` in `src/lib/audio.ts`; the audio must be licensed for distribution.
- **Speech input** for Read mode is not built. Browser speech recognition works poorly on single syllables; see the design notes.
- **Origin kanji** follow commonly cited tables; ン's origin is shown as uncertain. Have a native speaker or teacher review the data and the Traditional Chinese text.
- **Writing practice** covers single characters only. Contracted sounds (きゃ) and two-character katakana (ファ) appear in Learn and Read but not in Write.
