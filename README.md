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

1. **Fit**: the drawing is scaled and moved onto the model, with a little stretch allowed. The fit ignores the worst-matching 10% of points, so a stroke drawn short or a mark placed far out doesn't drag the rest.
2. **゛/゜**: for kana with voiced forms, each choice of small strokes is tried as the mark. Two ticks (or one zigzag) make a ゛, and one loop makes a ゜. The chosen strokes must sit up and to the right of the kana, anywhere from where marks usually go to well beyond. Without them, the rest must still be a complete kana, so か's third stroke or ぶ's dots are never taken for a mark. The mark must match the kana asked for: ば for ぱ, or a missing ゛, is wrong.
3. **Coverage**: every model stroke must have ink near it. Each stroke may first slide a few units toward the ink, since strokes drift independently, and dots and ticks get a larger allowance. A model stroke also counts as written if a drawn stroke of the same shape and length lies nearby, even when it sits lower or further in than the model's. Each drawn stroke can stand in for only one model stroke. A drawn stroke placed further off counts only for the nearest model stroke it resembles, and only if the shapes are very close, so one bar of キ can't stand in for both.
4. **Stray ink**: no stroke may be far from the model.
5. **Lookalikes**: the drawing is also fitted onto the kana it could realistically be mistaken for. These are the others in the same script (ね for ぬ) and the same sound in the other script (オ for お). A rival counts only if the drawing reads consistently as it, ゛/゜ included. If one fits clearly better, the answer is wrong. へ and ヘ are drawn the same, so either is accepted for the other.
6. **せ and セ**: these differ in one detail that the overall shape barely shows. In せ the horizontal is crossed by both downstrokes, while セ's right part hangs from its end. So せ and ぜ need at least two stroke crossings. セ and ゼ must not have せ's third stroke: a near-vertical stroke that crosses the horizontal to the right of the stroke that bends at the bottom. It must reach a little (3 units) above the horizontal, so a wobble where セ's horizontal turns into its hook isn't taken for a crossing. Counting crossings wouldn't work for セ: in generated writing, rejecting any セ with two crossings rejected 12–18% of genuine ones, because a joined or bent stroke easily adds a crossing.

The thresholds (`TOLERANCE`, `RECALL`) were tuned on generated handwriting (`handwriting.fixtures.ts`). The distortions are wobble, shifted and resized strokes, sheared and bowed strokes, stretching, rotation, random stroke order, reversed strokes, and strokes joined without lifting the pen. From `strokes.test.ts`:

- **Careful writing:** 100% of 143 kana accepted.
- **Hurried writing:** about 98% accepted.
- **Bent or sheared strokes:** about 98% accepted.
- **Small, off-centre writing** (wobble as large as at full size): 142 of 143 accepted.
- **゛/゜ written high or far out:** accepted.
- **A forgotten stroke:** caught in 111 of 115 cases.
- **Wrong kana:** 4 of 10,218 realistic pairs accepted as each other.

- **せ/セ:** a generated セ is no longer accepted as せ (13% before the crossing check), nor ゼ as ぜ (25% before). Nor is a generated せ accepted as セ, ぜ as ゼ, or a せ shaped like ㄝ as セ (35%, 61% and 78% before the third-stroke check).
- **Real writing:** drawings traced from users' screenshots (`user-samples.fixtures.ts`) are judged as they should be. Those wrongly rejected are now accepted, and a セ written for せ and two ぜ written for ゼ are rejected.

When a drawing is rejected, the app doesn't guess at the reason; it shows the model to compare with.

Real handwriting may need further tuning. To add a case, trace the screenshot's strokes into `user-samples.fixtures.ts`.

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
