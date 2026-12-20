import { cleanText, describeChar, GERESH, hasValidMarks, hebrewRuns, isMark, splitTiles, toGeresh } from '../../core/unicode';
import {
  allowedIn,
  detectLang,
  hasHebrewLetter,
  LANGUAGES,
  normalizeArabic,
  normalizeLatinApostrophes,
  type VoiceLang,
} from '../../core/scripts';
import type { ParseResult } from '../types';

/** Lines in the editor: the same cap as the other spelling lists. */
export const MAX_LETTERS = 20;
/**
 * Saved and shared lists are only checked against this safety cap, never against MAX_LETTERS:
 * the editor limit may grow, and data within a later limit must keep loading.
 */
export const STORED_MAX_LETTERS = 100;
/** Wrong letters per line: 1 to 3, so the kid chooses between 2 and 4 letters. */
export const MAX_WRONG = 3;
/** Characters in the spoken text (spaces count, marks don't). */
export const MAX_SAY_CHARS = 20;

/**
 * One line: the right letter, the wrong ones shown next to it, and what the voice
 * says (`s`, e.g. the letter's name) when the parent typed it; otherwise the letter itself.
 * Short keys keep the share link short.
 */
export interface LetterItem {
  l: string;
  w: string[];
  s?: string;
}

export interface LettersData {
  items: LetterItem[];
}

// The same separators as Choose Word: spaces, commas, periods, |, ;, /, -, the maqaf and the Arabic comma.
const SEPARATORS = /[\s,.|;/\-\u05BE\u060C]+/;
/** The spoken text in parentheses at the end of the line ("ذ د ز (ذال)"): [letters, spoken text], or null. */
function splitSay(line: string): [string, string] | null {
  // No regex with backtracking: the editor parses on every keystroke.
  const open = line.lastIndexOf('(');
  if (open < 0 || !line.endsWith(')') || line.indexOf(')') !== line.length - 1) return null;
  return [line.slice(0, open), line.slice(open + 1, -1)];
}
/**
 * Code units in a stored letter or spoken text: above any text the editor accepts (20 letters,
 * each with up to 4 marks and a geresh, is 120), so a longer one is rejected before it is checked.
 */
const STORED_MAX_CHARS = 256;
// One Arabic letter (not the tatweel) and up to 3 harakat (U+064B–U+065F, superscript alef).
const ARABIC_ONE = /^[ؠ-ؿف-يٮ-ۓەۮۯۺ-ۼۿݐ-ݿࢠ-ࣉ][\u064B-\u065F\u0670]{0,3}$/;
const LATIN_ONE = /^[A-Za-zÀ-ÖØ-öø-ɏ]$/;
/** Niqqud or harakat: any of them marks a letter as "with marks". */
const hasMarks = (text: string) => /\p{M}/u.test(text);
/** Letters only: marks don't count toward the length. */
const visibleLength = (text: string) => [...text.replace(/\p{M}/gu, '')].length;

/** The language of a line's letters: Hebrew, Arabic or English, from their script. */
export function letterLang(text: string): VoiceLang | 'mixed' | null {
  const foreign = detectLang(text);
  if (hasHebrewLetter(text)) return foreign === null ? 'he' : 'mixed';
  return foreign;
}

const langName = (lang: VoiceLang) => (lang === 'he' ? 'עברית' : LANGUAGES[lang].name);

/** Checks one already-normalized letter; returns an error without the line number, or null. */
function checkLetter(token: string, lang: VoiceLang, strictMarks: boolean): string | null {
  if (token === '') return 'אות ריקה';
  if (lang === 'he') {
    const split = splitTiles(token);
    if (!split.ok) {
      const bad = split.badChar;
      if (bad === GERESH) return `גרש ${describeChar(bad)} בלי אות`;
      if (isMark(bad)) return `סימן ניקוד ${describeChar(bad)} בלי אות`;
      return `התו ${describeChar(bad)} אינו אות עברית`;
    }
    if (split.tiles.length > 1) return `"${token}" — כתבו אות אחת בכל פעם, עם רווח בין האותיות`;
    if (strictMarks && !hasValidMarks(split.tiles[0])) return `יותר מדי סימני ניקוד על האות "${token[0]}"`;
    return null;
  }
  if ((lang === 'ar' ? ARABIC_ONE : LATIN_ONE).test(token)) return null;
  if (visibleLength(token) > 1) return `"${token}" — כתבו אות אחת בכל פעם, עם רווח בין האותיות`;
  return `"${token}" אינו אות ב${langName(lang)}`;
}

/** Checks the spoken text (already normalized) in the line's language; an error, or null. */
function checkSay(say: string, lang: VoiceLang, strictMarks: boolean): string | null {
  if (say === '') return 'סוגריים ריקים — כתבו בהם מה הקול יגיד, או מחקו אותם';
  if (letterLang(say) !== lang) return `מה שבסוגריים צריך להיות ב${langName(lang)}, כמו האותיות`;
  for (const char of say) {
    const ok =
      lang === 'he'
        ? /[\s\u05B0-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7א-ת׳]/.test(char)
        : allowedIn(lang, char) && char !== '/';
    if (!ok) return `בסוגריים: התו ${describeChar(char)} לא שייך ל${langName(lang)}`;
  }
  if (lang === 'he') {
    for (const run of hebrewRuns(say)) {
      const split = splitTiles(run);
      if (!split.ok) return `בסוגריים: ${isMark(split.badChar) ? 'סימן' : 'תו'} ${describeChar(split.badChar)} בלי אות`;
      const overMarked = strictMarks ? split.tiles.find((t) => !hasValidMarks(t)) : undefined;
      if (overMarked) return `בסוגריים: יותר מדי סימני ניקוד על האות "${overMarked[0]}"`;
    }
  }
  if (visibleLength(say) > MAX_SAY_CHARS) return `"${say}" ארוך מ-${MAX_SAY_CHARS} תווים`;
  // Marks don't count toward the length; a pile of them must not pass here and fail on load.
  if (say.length > STORED_MAX_CHARS) return 'בסוגריים יש יותר מדי סימני ניקוד';
  return null;
}

/** Same characters for the same text from any app; a geresh only in Hebrew, "'" stays ASCII elsewhere. */
function normalizePart(text: string): string {
  const clean = cleanText(text).trim();
  return hasHebrewLetter(clean) ? toGeresh(clean) : normalizeLatinApostrophes(normalizeArabic(clean));
}

interface Entry {
  letter: string | undefined;
  wrong: readonly string[];
  say: string | undefined;
}

interface LineResult {
  item: LetterItem | null;
  errors: string[];
  warnings: string[];
}

function checkItem({ letter, wrong: tokens, say }: Entry, line: number, strictMarks: boolean): LineResult {
  const fail = (e: string): LineResult => ({ item: null, errors: [`שורה ${line}: ${e}`], warnings: [] });
  if (letter === undefined || letter === '') return fail('לא נמצאה אות');
  const lang = letterLang([letter, ...tokens].join(''));
  if (lang === 'mixed') return fail('כל האותיות בשורה צריכות להיות באותה שפה (עברית, ערבית או אנגלית)');
  if (lang === null) return fail(`${describeChar([...letter][0])} אינו אות בעברית, בערבית או באנגלית`);

  const errors: string[] = [];
  const warnings: string[] = [];
  for (const token of [letter, ...tokens]) {
    const error = checkLetter(token, lang, strictMarks);
    if (error) errors.push(`שורה ${line}: ${error}`);
  }
  if (say !== undefined) {
    const error = checkSay(say, lang, strictMarks);
    if (error) errors.push(`שורה ${line}: ${error}`);
  }
  if (errors.length) return { item: null, errors, warnings };

  const wrong: string[] = [];
  for (const token of tokens) {
    if (token === letter) warnings.push(`שורה ${line}: "${token}" זהה לאות הנכונה — לא תוצג`);
    else if (wrong.includes(token)) warnings.push(`שורה ${line}: "${token}" מופיעה פעמיים — תוצג פעם אחת`);
    else wrong.push(token);
  }
  if (wrong.length === 0) return fail(`אין אותיות שגויות ל"${letter}" — כתבו לפחות אחת`);
  if (wrong.length > MAX_WRONG) {
    const over = wrong.length - MAX_WRONG;
    const fix = over === 1 ? 'מחקו אות אחת' : `מחקו ${over} אותיות`;
    return { item: null, errors: [`שורה ${line}: ${wrong.length} אותיות שגויות, אפשר עד ${MAX_WRONG} — ${fix}`], warnings };
  }
  if (wrong.length === 1) warnings.push(`שורה ${line}: רק אות שגויה אחת — הילד יבחר בין 2 אותיות`);
  const options = [letter, ...wrong];
  if (options.some(hasMarks) && !options.every(hasMarks)) {
    warnings.push(`שורה ${line}: רק לחלק מהאותיות יש ניקוד — כך קל לזהות את התשובה`);
  }
  const item: LetterItem = say === undefined ? { l: letter, w: wrong } : { l: letter, w: wrong, s: say };
  return { item, errors, warnings };
}

function checkList(entries: readonly Entry[], strictMarks: boolean, maxLines: number): ParseResult<LettersData> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const items: LetterItem[] = [];
  entries.forEach((entry, i) => {
    const r = checkItem(entry, i + 1, strictMarks);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    if (r.item) items.push(r.item);
  });

  if (entries.length === 0) errors.push('לא הוזנו אותיות');
  if (entries.length > maxLines) errors.push(`אפשר עד ${maxLines} שורות (הוזנו ${entries.length})`);
  const letters = items.map((it) => it.l);
  const dupes = [...new Set(letters.filter((l, i) => letters.indexOf(l) !== i))];
  if (dupes.length) warnings.push(`אותיות שמופיעות פעמיים: ${dupes.join(', ')}`);

  return { data: errors.length ? null : { items }, errors, warnings };
}

/** One line per letter: the right letter, then 1–3 wrong ones, then optionally "(what the voice says)". */
export function parseLetters(text: string, { strictMarks = true } = {}): ParseResult<LettersData> {
  const errors: string[] = [];
  const entries: Entry[] = [];
  cleanText(text)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .forEach((raw, i) => {
      const m = splitSay(raw);
      const letters = m ? m[0] : raw;
      if (/[()]/.test(letters)) {
        errors.push(`שורה ${i + 1}: סוגריים רק פעם אחת, בסוף השורה — למה שהקול יגיד`);
      }
      const [letter, ...wrong] = normalizePart(letters)
        .split(SEPARATORS)
        .filter((t) => t.length > 0);
      entries.push({ letter, wrong, say: m ? normalizePart(m[1]) : undefined });
    });
  const result = checkList(entries, strictMarks, MAX_LETTERS);
  if (errors.length === 0) return result;
  return { data: null, errors: [...errors, ...result.errors], warnings: result.warnings };
}

/** One line of editor text for an item; also its key for saved progress. */
export const itemLine = (item: LetterItem): string =>
  [item.l, ...item.w].join(' ') + (item.s === undefined ? '' : ` (${item.s})`);

export const toText = (data: LettersData): string => data.items.map(itemLine).join('\n');

/** The voice's language for an item (from its letters; checked data is never mixed). */
export const itemLang = (item: LetterItem): VoiceLang => {
  const lang = letterLang(item.l);
  return lang === 'he' || lang === 'ar' || lang === 'en' ? lang : 'he';
};

/** Validates stored or shared data by re-checking it with the same rules (without editor-only rules). */
export function deserializeLetters(raw: unknown, version: number): LettersData | null {
  if (version !== 1) return null;
  if (typeof raw !== 'object' || raw === null) return null;
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length > STORED_MAX_LETTERS) return null;
  const short = (x: unknown) => typeof x === 'string' && x.length <= STORED_MAX_CHARS;
  const valid = items.every((it) => {
    if (typeof it !== 'object' || it === null) return false;
    const { l, w, s } = it as Partial<LetterItem>;
    return short(l) && Array.isArray(w) && w.length <= MAX_WRONG * 2 /* room for a later raise */ && w.every(short) && (s === undefined || short(s));
  });
  if (!valid) return null;
  // Each stored field is checked as it is (not re-split), without editor-only rules.
  const entries = (items as LetterItem[]).map((it) => ({
    letter: normalizePart(it.l),
    wrong: it.w.map(normalizePart),
    say: it.s === undefined ? undefined : normalizePart(it.s),
  }));
  return checkList(entries, false, STORED_MAX_LETTERS).data;
}
