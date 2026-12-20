/** Validation of one word for a letter-tile game, shared by every such activity. */
import { describeChar, hasValidMarks, splitTiles, type SplitResult } from '../../../core/unicode';
import { textLang, type VoiceLang } from '../../../core/scripts';
import { isScramblable } from '../../../core/shuffle';

export const MAX_TILES = 10;

// An Arabic tile: one letter (not the tatweel) with its harakat (U+064B–U+065F, superscript alef).
const ARABIC_TILE = /[ؠ-ؿف-يٮ-ۓەۮۯۺ-ۼۿݐ-ݿࢠ-ࣉ][\u064B-\u065F\u0670]*/y;
const HARAKA = /[\u064B-\u065F\u0670]/g;
/** At most this many harakat on one Arabic letter (shadda + vowel + tanwin is already rare). */
const MAX_HARAKAT = 3;
// An English tile: one Latin letter.
const LATIN_TILE = /[A-Za-zÀ-ÖØ-öø-ɏ]/y;

/**
 * Arabic letters that never join the letter after them (alef and its hamza forms, dal, thal,
 * ra, zay, waw, waw with hamza, hamza, ta marbuta). In a word where every letter but the last
 * is one of these, each letter keeps its separate shape — so a tile looks exactly as in the word.
 */
const NON_JOINING = new Set([...'اأإآٱدذرزوؤءة']);
const NON_JOINING_LIST = 'ا د ذ ر ز و';

/** The language of a word's tiles: Hebrew unless its letters are Arabic or Latin. */
export function wordLang(word: string): VoiceLang {
  const lang = textLang(word);
  return lang === 'ar' || lang === 'en' ? lang : 'he';
}

function splitWith(re: RegExp, word: string): SplitResult {
  const tiles: string[] = [];
  let pos = 0;
  while (pos < word.length) {
    re.lastIndex = pos;
    const match = re.exec(word);
    if (!match) return { ok: false, badChar: String.fromCodePoint(word.codePointAt(pos) ?? 0) };
    tiles.push(match[0]);
    pos = re.lastIndex;
  }
  return { ok: true, tiles };
}

/** Splits an already-normalized word into tiles in its own language: a letter with its marks. */
export function splitWord(word: string): SplitResult {
  const lang = wordLang(word);
  if (lang === 'ar') return splitWith(ARABIC_TILE, word);
  if (lang === 'en') return splitWith(LATIN_TILE, word);
  return splitTiles(word);
}

/** Error for an Arabic word whose tiles wouldn't look as in the word, or with too many harakat; null if fine. */
function checkArabic(word: string, tiles: readonly string[]): string | null {
  const overMarked = tiles.find((t) => (t.match(HARAKA) ?? []).length > MAX_HARAKAT);
  if (overMarked) return `יותר מדי סימני ניקוד על האות "${overMarked[0]}"`;
  const joining = tiles.slice(0, -1).find((t) => !NON_JOINING.has(t[0]));
  if (joining) {
    return (
      `"${word}": בערבית אפשר כרגע רק מילים שהאותיות בהן לא מתחברות לאות שאחריהן (${NON_JOINING_LIST}), ` +
      `חוץ מהאות האחרונה — "${joining[0]}" מתחברת`
    );
  }
  return null;
}

/**
 * Checks an already-normalized word. Returns its tiles, or an error message
 * without the line number. `strictMarks: false` skips the marks-per-letter
 * check, for data saved before that rule existed. Arabic and English words
 * only with `foreign` (Scrambled Words); otherwise only Hebrew letters.
 */
export function checkWord(
  word: string,
  strictMarks: boolean,
  { foreign = false } = {},
): { tiles: string[] } | { error: string } {
  const lang = textLang(word);
  if (foreign && lang === 'mixed') return { error: `"${word}" — כל המילה צריכה להיות בשפה אחת` };
  const split = foreign ? splitWord(word) : splitTiles(word);
  if (!split.ok) {
    const where = foreign && lang === 'ar' ? 'בערבית' : foreign && lang === 'en' ? 'באנגלית' : 'עברית';
    return { error: `התו ${describeChar(split.badChar)} אינו אות ${where}` };
  }
  if (foreign && lang === 'ar') {
    const error = checkArabic(word, split.tiles);
    if (error) return { error };
  } else {
    const overMarked = strictMarks ? split.tiles.find((t) => !hasValidMarks(t)) : undefined;
    if (overMarked) return { error: `יותר מדי סימני ניקוד על האות "${overMarked[0]}"` };
  }
  if (split.tiles.length > MAX_TILES) return { error: `"${word}" ארוכה מ-${MAX_TILES} אותיות` };
  if (!isScramblable(split.tiles)) {
    return { error: `אי אפשר לבלגן את "${word}" — צריך לפחות שתי אותיות שונות` };
  }
  return { tiles: split.tiles };
}
