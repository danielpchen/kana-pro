// The kana table: every character the app teaches, grouped into rows.
//
// romaji: accepted spellings. The first is the canonical (Hepburn) form shown
// to the user; the rest are Kunrei-shiki / IME spellings that are also accepted
// when typing. Two entries whose romaji lists overlap sound the same (じ/ぢ,
// ず/づ, お/を), and are never offered as distractors for each other.
//
// origin: the man'yōgana kanji each basic kana developed from. Hiragana came
// from the cursive form of the whole kanji; katakana mostly from one part of a
// kanji (or the whole of a simple one).

export type Script = 'hira' | 'kata';
export type Category = 'basic' | 'dakuten' | 'yoon' | 'extended';

export interface KanaEntry {
  hira?: string;
  kata: string;
  romaji: string[];
  originHira?: string;
  originKata?: string;
  /** Unambiguous romaji for prompts where sound alone is ambiguous (ぢ → di). */
  key?: string;
}

export interface Row {
  id: string;
  category: Category;
  cols: 3 | 5;
  cells: (KanaEntry | null)[];
}

const e = (hira: string | undefined, kata: string, romaji: string, oh?: string, ok?: string, key?: string): KanaEntry => ({
  hira,
  kata,
  romaji: romaji.split(' '),
  originHira: oh,
  originKata: ok,
  key,
});

export const ROWS: Row[] = [
  // ── Basic (gojūon) ──
  { id: 'a', category: 'basic', cols: 5, cells: [
    e('あ', 'ア', 'a', '安', '阿'), e('い', 'イ', 'i', '以', '伊'), e('う', 'ウ', 'u', '宇', '宇'),
    e('え', 'エ', 'e', '衣', '江'), e('お', 'オ', 'o', '於', '於')] },
  { id: 'ka', category: 'basic', cols: 5, cells: [
    e('か', 'カ', 'ka', '加', '加'), e('き', 'キ', 'ki', '幾', '幾'), e('く', 'ク', 'ku', '久', '久'),
    e('け', 'ケ', 'ke', '計', '介'), e('こ', 'コ', 'ko', '己', '己')] },
  { id: 'sa', category: 'basic', cols: 5, cells: [
    e('さ', 'サ', 'sa', '左', '散'), e('し', 'シ', 'shi si', '之', '之'), e('す', 'ス', 'su', '寸', '須'),
    e('せ', 'セ', 'se', '世', '世'), e('そ', 'ソ', 'so', '曽', '曽')] },
  { id: 'ta', category: 'basic', cols: 5, cells: [
    e('た', 'タ', 'ta', '太', '多'), e('ち', 'チ', 'chi ti', '知', '千'), e('つ', 'ツ', 'tsu tu', '川', '川'),
    e('て', 'テ', 'te', '天', '天'), e('と', 'ト', 'to', '止', '止')] },
  { id: 'na', category: 'basic', cols: 5, cells: [
    e('な', 'ナ', 'na', '奈', '奈'), e('に', 'ニ', 'ni', '仁', '二'), e('ぬ', 'ヌ', 'nu', '奴', '奴'),
    e('ね', 'ネ', 'ne', '祢', '祢'), e('の', 'ノ', 'no', '乃', '乃')] },
  { id: 'ha', category: 'basic', cols: 5, cells: [
    e('は', 'ハ', 'ha', '波', '八'), e('ひ', 'ヒ', 'hi', '比', '比'), e('ふ', 'フ', 'fu hu', '不', '不'),
    e('へ', 'ヘ', 'he', '部', '部'), e('ほ', 'ホ', 'ho', '保', '保')] },
  { id: 'ma', category: 'basic', cols: 5, cells: [
    e('ま', 'マ', 'ma', '末', '末'), e('み', 'ミ', 'mi', '美', '三'), e('む', 'ム', 'mu', '武', '牟'),
    e('め', 'メ', 'me', '女', '女'), e('も', 'モ', 'mo', '毛', '毛')] },
  { id: 'ya', category: 'basic', cols: 5, cells: [
    e('や', 'ヤ', 'ya', '也', '也'), null, e('ゆ', 'ユ', 'yu', '由', '由'), null, e('よ', 'ヨ', 'yo', '与', '与')] },
  { id: 'ra', category: 'basic', cols: 5, cells: [
    e('ら', 'ラ', 'ra', '良', '良'), e('り', 'リ', 'ri', '利', '利'), e('る', 'ル', 'ru', '留', '流'),
    e('れ', 'レ', 're', '礼', '礼'), e('ろ', 'ロ', 'ro', '呂', '呂')] },
  { id: 'wa', category: 'basic', cols: 5, cells: [
    e('わ', 'ワ', 'wa', '和', '和'), null, null, null, e('を', 'ヲ', 'o wo', '遠', '乎', 'wo')] },
  { id: 'n', category: 'basic', cols: 5, cells: [
    e('ん', 'ン', "n nn n'", '无', undefined), null, null, null, null] },

  // ── Dakuten / handakuten ──
  { id: 'ga', category: 'dakuten', cols: 5, cells: [
    e('が', 'ガ', 'ga'), e('ぎ', 'ギ', 'gi'), e('ぐ', 'グ', 'gu'), e('げ', 'ゲ', 'ge'), e('ご', 'ゴ', 'go')] },
  { id: 'za', category: 'dakuten', cols: 5, cells: [
    e('ざ', 'ザ', 'za'), e('じ', 'ジ', 'ji zi'), e('ず', 'ズ', 'zu'), e('ぜ', 'ゼ', 'ze'), e('ぞ', 'ゾ', 'zo')] },
  { id: 'da', category: 'dakuten', cols: 5, cells: [
    e('だ', 'ダ', 'da'), e('ぢ', 'ヂ', 'ji di dji', undefined, undefined, 'di'), e('づ', 'ヅ', 'zu du dzu', undefined, undefined, 'du'),
    e('で', 'デ', 'de'), e('ど', 'ド', 'do')] },
  { id: 'ba', category: 'dakuten', cols: 5, cells: [
    e('ば', 'バ', 'ba'), e('び', 'ビ', 'bi'), e('ぶ', 'ブ', 'bu'), e('べ', 'ベ', 'be'), e('ぼ', 'ボ', 'bo')] },
  { id: 'pa', category: 'dakuten', cols: 5, cells: [
    e('ぱ', 'パ', 'pa'), e('ぴ', 'ピ', 'pi'), e('ぷ', 'プ', 'pu'), e('ぺ', 'ペ', 'pe'), e('ぽ', 'ポ', 'po')] },

  // ── Yōon (contracted sounds) ──
  { id: 'kya', category: 'yoon', cols: 3, cells: [e('きゃ', 'キャ', 'kya'), e('きゅ', 'キュ', 'kyu'), e('きょ', 'キョ', 'kyo')] },
  { id: 'sha', category: 'yoon', cols: 3, cells: [e('しゃ', 'シャ', 'sha sya'), e('しゅ', 'シュ', 'shu syu'), e('しょ', 'ショ', 'sho syo')] },
  { id: 'cha', category: 'yoon', cols: 3, cells: [e('ちゃ', 'チャ', 'cha tya cya'), e('ちゅ', 'チュ', 'chu tyu cyu'), e('ちょ', 'チョ', 'cho tyo cyo')] },
  { id: 'nya', category: 'yoon', cols: 3, cells: [e('にゃ', 'ニャ', 'nya'), e('にゅ', 'ニュ', 'nyu'), e('にょ', 'ニョ', 'nyo')] },
  { id: 'hya', category: 'yoon', cols: 3, cells: [e('ひゃ', 'ヒャ', 'hya'), e('ひゅ', 'ヒュ', 'hyu'), e('ひょ', 'ヒョ', 'hyo')] },
  { id: 'mya', category: 'yoon', cols: 3, cells: [e('みゃ', 'ミャ', 'mya'), e('みゅ', 'ミュ', 'myu'), e('みょ', 'ミョ', 'myo')] },
  { id: 'rya', category: 'yoon', cols: 3, cells: [e('りゃ', 'リャ', 'rya'), e('りゅ', 'リュ', 'ryu'), e('りょ', 'リョ', 'ryo')] },
  { id: 'gya', category: 'yoon', cols: 3, cells: [e('ぎゃ', 'ギャ', 'gya'), e('ぎゅ', 'ギュ', 'gyu'), e('ぎょ', 'ギョ', 'gyo')] },
  { id: 'ja', category: 'yoon', cols: 3, cells: [e('じゃ', 'ジャ', 'ja zya jya'), e('じゅ', 'ジュ', 'ju zyu jyu'), e('じょ', 'ジョ', 'jo zyo jyo')] },
  { id: 'bya', category: 'yoon', cols: 3, cells: [e('びゃ', 'ビャ', 'bya'), e('びゅ', 'ビュ', 'byu'), e('びょ', 'ビョ', 'byo')] },
  { id: 'pya', category: 'yoon', cols: 3, cells: [e('ぴゃ', 'ピャ', 'pya'), e('ぴゅ', 'ピュ', 'pyu'), e('ぴょ', 'ピョ', 'pyo')] },

  // ── Extended katakana (sounds used in loanwords; no hiragana form) ──
  { id: 'ext', category: 'extended', cols: 5, cells: [
    e(undefined, 'ヴ', 'vu'), e(undefined, 'ファ', 'fa'), e(undefined, 'フィ', 'fi'), e(undefined, 'フェ', 'fe'), e(undefined, 'フォ', 'fo'),
    e(undefined, 'ティ', 'ti thi'), e(undefined, 'ディ', 'di dhi'), e(undefined, 'ウィ', 'wi'), e(undefined, 'ウェ', 'we'), e(undefined, 'ウォ', 'wo'),
    e(undefined, 'シェ', 'she sye'), e(undefined, 'ジェ', 'je zye jye'), e(undefined, 'チェ', 'che tye cye'), null, null] },
];

export const CATEGORIES: Category[] = ['basic', 'dakuten', 'yoon', 'extended'];

/** One testable character: a kana entry in one script. `char` is its id. */
export interface Item {
  char: string;
  script: Script;
  entry: KanaEntry;
  row: Row;
}

export const ITEMS: Item[] = [];
export const ITEM_BY_CHAR = new Map<string, Item>();
for (const row of ROWS) {
  for (const entry of row.cells) {
    if (!entry) continue;
    for (const script of ['hira', 'kata'] as const) {
      const char = entry[script];
      if (!char) continue;
      const item: Item = { char, script, entry, row };
      ITEMS.push(item);
      ITEM_BY_CHAR.set(char, item);
    }
  }
}

export const rowHasScript = (row: Row, script: Script) => row.cells.some((c) => c && c[script]);

/** Items in the given rows and scripts, in table order. */
export function itemsFor(rowIds: string[], scripts: Script[]): Item[] {
  const set = new Set(rowIds);
  return ITEMS.filter((it) => set.has(it.row.id) && scripts.includes(it.script));
}

/** The same sound in the other script, if it exists (あ ↔ ア). */
export function counterpart(item: Item): Item | undefined {
  const other = item.script === 'hira' ? item.entry.kata : item.entry.hira;
  return other ? ITEM_BY_CHAR.get(other) : undefined;
}

export const canonical = (entry: KanaEntry) => entry.romaji[0];

/** Romaji for a prompt where the learner must produce this exact kana. */
export function promptRomaji(entry: KanaEntry): string {
  return entry.key && entry.key !== entry.romaji[0] ? `${entry.romaji[0]} (${entry.key})` : entry.romaji[0];
}

/** True if a and b can't be told apart by sound/romaji (じ/ぢ, お/を, チ/ティ). */
export function soundsAlike(a: KanaEntry, b: KanaEntry): boolean {
  return a.romaji.some((r) => b.romaji.includes(r));
}

/** Pairs learners commonly confuse; used to pick harder distractors. */
const CONFUSABLE_GROUPS = [
  'あおめぬ', 'いりこ', 'うらつ', 'きさちら', 'けはほ', 'ねれわ', 'るろ', 'しつ', 'たな', 'まも', 'くへ', 'のめ', 'ゆよ',
  'シツ', 'ソンリ', 'ウワフ', 'クケタ', 'チテ', 'コユヨロ', 'スヌ', 'ナメ', 'アマ', 'ルレ', 'ハヘ', 'セサ', 'ノメ', 'ヲフ', 'ラフ',
];
const CONFUSABLE = new Map<string, string[]>();
for (const g of CONFUSABLE_GROUPS) {
  for (const c of g) CONFUSABLE.set(c, [...(CONFUSABLE.get(c) ?? []), ...[...g].filter((x) => x !== c)]);
}
export const confusablesOf = (char: string) => CONFUSABLE.get(char) ?? [];

/** Variant kanji forms shown to Traditional Chinese readers next to the origin. */
export const TRADITIONAL_FORM: Record<string, string> = { 与: '與', 曽: '曾', 祢: '禰', 礼: '禮' };

/** Whether a character can be practised on the single-character writing pad. */
export const isWritable = (item: Item) => [...item.char].length === 1;
