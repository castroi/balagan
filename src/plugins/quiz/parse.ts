import { cleanText, describeChar, GERESH, hasValidMarks, hebrewRuns, MARK_CLASS, splitTiles } from '../../core/unicode';
import type { ParseResult } from '../types';

/** Questions per quiz in the editor. */
export const MAX_QUESTIONS = 30;
/**
 * Saved and shared quizzes are only checked against this safety cap, never against MAX_QUESTIONS:
 * the editor limit may grow, and data within a later limit must keep loading.
 */
export const STORED_MAX_QUESTIONS = 100;
/** Answers per question: 2 to 4 (labelled א–ד). */
export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 4;
/** Characters, spaces included and marks not counted: the question and 4 answers fit a 360×640 phone. */
export const MAX_QUESTION_CHARS = 100;
export const MAX_ANSWER_CHARS = 30;
/** Marks the correct answer, at its start or end. */
export const CORRECT_MARK = '*';

/** The answer labels, in order. */
export const LABELS = ['א', 'ב', 'ג', 'ד'] as const;
/** Labels recognised when reading: two past ד, so a 5th answer is reported instead of joining answer ד. */
const READ_LABELS = [...LABELS, 'ה', 'ו'];

/** One question, stored as the parent typed it: the answers in their order, and which one is correct. */
export interface QuizItem {
  q: string;
  a: string[];
  /** Index of the correct answer in `a`. */
  c: number;
}

export interface QuizData {
  items: QuizItem[];
}

/** Letters only: niqqud and other combining marks don't count toward the length. */
const visibleLength = (text: string) => [...text.replace(/\p{M}/gu, '')].length;

// "1." / "1)" / "12 ." before a question — not a number in the question itself ("3.14 הוא…").
const NUMBERING = /^\d{1,3}\s*[.)](?!\d)\s*/;

const HEBREW_LETTER = /[\u05D0-\u05EA]/;
const MARK = new RegExp(`[${MARK_CLASS}]`);
const APOSTROPHE = /['‘’]/;

/**
 * Cleans one line: an apostrophe right after a Hebrew letter is a geresh (ג׳ירפה, א׳); an apostrophe
 * used as a quote mark ('פוליס') stays an ASCII apostrophe, so it isn't reported as a geresh without a letter.
 */
export function quizText(line: string): string {
  const text = cleanText(line);
  let out = '';
  let open = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (!APOSTROPHE.test(char)) {
      out += char;
      continue;
    }
    let j = i - 1;
    while (j >= 0 && MARK.test(text[j])) j--;
    const prev = j >= 0 ? text[j] : '';
    const next = text[i + 1] ?? '';
    if (HEBREW_LETTER.test(prev) && (!open || HEBREW_LETTER.test(next))) {
      out += GERESH;
    } else {
      // An opening quote before a word, or the closing one after it.
      if (HEBREW_LETTER.test(prev)) open = false;
      else if (!/[\p{L}\p{N}]/u.test(prev) && /\p{L}/u.test(next)) open = true;
      out += "'";
    }
  }
  return out;
}
// A label after its letter: "א." "א)" "א׳" (the apostrophe is already a geresh), optionally "(א)".
// A geresh counts only before a space: "ג׳ירפה" starts a question, not answer ג.
const LABEL_END = `\\s*(?:[.)]|${GERESH}(?=\\s))`;
const LINE_LABEL = new RegExp(`^\\(?([${READ_LABELS.join('')}])${LABEL_END}\\s*`);

/** Splits an answers line at its labels, in order (א, then ב…), so a label-like letter inside an answer stays text. */
function splitAnswers(line: string, first: number): { label: number; text: string }[] {
  const out: { label: number; text: string }[] = [];
  let label = first;
  let rest = line.replace(LINE_LABEL, '');
  for (;;) {
    const next = READ_LABELS[label + 1];
    const m = next === undefined ? null : new RegExp(`(?:^|\\s)\\(?${next}${LABEL_END}\\s*`).exec(rest);
    if (!m) {
      out.push({ label, text: rest.trim() });
      return out;
    }
    out.push({ label, text: rest.slice(0, m.index).trim() });
    rest = rest.slice(m.index + m[0].length);
    label++;
  }
}

/** Checks one text (question or answer); returns an error without the line number, or null. */
function checkText(text: string, max: number, strictMarks: boolean): string | null {
  for (const char of text) {
    if (/[\p{C}]/u.test(char)) return `התו ${describeChar(char)} לא מתאים לטקסט`;
    // Only Hebrew letters: the Hebrew voice must never read a foreign word (that's "איך אומרים?").
    if (/\p{L}/u.test(char) && !HEBREW_LETTER.test(char)) {
      return `התו ${describeChar(char)} אינו אות עברית — בחידון רק עברית (מילים בשפה אחרת: "איך אומרים?")`;
    }
  }
  for (const run of hebrewRuns(text)) {
    const split = splitTiles(run);
    if (!split.ok) {
      const bad = split.badChar;
      return bad === GERESH ? `גרש ${describeChar(bad)} בלי אות` : `סימן ניקוד ${describeChar(bad)} בלי אות`;
    }
    const overMarked = strictMarks ? split.tiles.find((t) => !hasValidMarks(t)) : undefined;
    if (overMarked) return `יותר מדי סימני ניקוד על האות "${overMarked[0]}"`;
  }
  if (!/[\p{L}\p{N}]/u.test(text)) return 'אין בו אותיות';
  if (visibleLength(text) > max) return `"${text}" ארוך מ-${max} תווים`;
  return null;
}

interface ItemResult {
  item: QuizItem | null;
  errors: string[];
}

/** Checks one question and its answers (with the correct mark removed); `where` names it in messages. */
function checkItem(q: string, answers: readonly string[], correct: number[], where: string, strictMarks: boolean): ItemResult {
  const errors: string[] = [];
  const qError = checkText(q, MAX_QUESTION_CHARS, strictMarks);
  if (qError) errors.push(`${where}: ${qError === 'אין בו אותיות' ? 'בשאלה אין אותיות' : qError}`);
  if (answers.length > MAX_ANSWERS) errors.push(`${where}: ${answers.length} תשובות, אפשר עד ${MAX_ANSWERS}`);
  if (answers.length < MIN_ANSWERS) {
    errors.push(`${where}: ${answers.length === 0 ? 'אין תשובות' : 'רק תשובה אחת'} — כתבו ${MIN_ANSWERS}–${MAX_ANSWERS} תשובות בשורה שמתחילה ב-א.`);
  }
  answers.forEach((a, i) => {
    const label = READ_LABELS[i] ?? String(i + 1);
    if (a === '') errors.push(`${where}: תשובה ${label} ריקה`);
    else {
      const e = checkText(a, MAX_ANSWER_CHARS, strictMarks);
      if (e) errors.push(`${where}, תשובה ${label}: ${e}`);
    }
  });
  const seen = new Set<string>();
  for (const a of answers) {
    if (a !== '' && seen.has(a)) errors.push(`${where}: התשובה "${a}" מופיעה פעמיים`);
    seen.add(a);
  }
  if (answers.length >= MIN_ANSWERS && answers.length <= MAX_ANSWERS) {
    if (correct.length === 0) errors.push(`${where}: לא סומנה תשובה נכונה — הוסיפו ${CORRECT_MARK} בסוף התשובה הנכונה`);
    if (correct.length > 1) errors.push(`${where}: סומנו ${correct.length} תשובות נכונות — אפשר רק אחת`);
  }
  if (errors.length) return { item: null, errors };
  return { item: { q, a: [...answers], c: correct[0] }, errors };
}

/** Checks the whole quiz; `max` is the editor limit or the stored safety cap. */
function checkList(
  entries: readonly { q: string; answers: string[]; correct: number[]; where: string }[],
  extraErrors: readonly string[],
  strictMarks: boolean,
  max: number,
): ParseResult<QuizData> {
  const errors = [...extraErrors];
  const warnings: string[] = [];
  const items: QuizItem[] = [];
  for (const e of entries) {
    const r = checkItem(e.q, e.answers, e.correct, e.where, strictMarks);
    errors.push(...r.errors);
    if (r.item) items.push(r.item);
  }
  if (entries.length === 0 && extraErrors.length === 0) errors.push('לא הוזנו שאלות');
  if (entries.length > max) errors.push(`אפשר עד ${max} שאלות (הוזנו ${entries.length})`);
  const qs = items.map((it) => it.q);
  const dupes = [...new Set(qs.filter((q, i) => qs.indexOf(q) !== i))];
  if (dupes.length) warnings.push(`שאלות שמופיעות פעמיים: ${dupes.join(' · ')}`);
  return { data: errors.length ? null : { items }, errors, warnings };
}

/** Removes the correct mark from the start or end of an answer; tells whether it was there. */
function takeMark(text: string): { text: string; marked: boolean } {
  const t = text.trim();
  if (t.endsWith(CORRECT_MARK)) return { text: t.slice(0, -1).trim(), marked: true };
  if (t.startsWith(CORRECT_MARK)) return { text: t.slice(1).trim(), marked: true };
  return { text: t, marked: false };
}

/**
 * A question on its own line (numbering like "1." is removed), then its answers on lines that start
 * with a label: all on one line ("א. … ב. … ג. … ד. …") or one per line. The correct answer ends with *.
 */
export function parseQuiz(text: string, { strictMarks = true } = {}): ParseResult<QuizData> {
  const lines = cleanText(text)
    .split('\n')
    .map((l) => quizText(l).trim())
    .filter((l) => l.length > 0);

  const extraErrors: string[] = [];
  const entries: { q: string; answers: string[]; correct: number[]; where: string }[] = [];
  let current: (typeof entries)[number] | null = null;
  lines.forEach((line, i) => {
    const label = LINE_LABEL.exec(line);
    const first = label ? READ_LABELS.indexOf(label[1]) : -1;
    if (!label) {
      current = { q: line.replace(NUMBERING, '').trim(), answers: [], correct: [], where: `שאלה ${entries.length + 1}` };
      entries.push(current);
      return;
    }
    // A new "א." after answers: the question before it is missing.
    if (!current || (first === 0 && current.answers.length > 0)) {
      extraErrors.push(`שורה ${i + 1}: תשובות בלי שאלה — כתבו את השאלה בשורה שלפניהן`);
      return;
    }
    if (first !== current.answers.length) {
      const expected = READ_LABELS[current.answers.length];
      extraErrors.push(
        expected === undefined
          ? `${current.where}: יותר מ-${MAX_ANSWERS} תשובות`
          : `שורה ${i + 1}: ציפינו לתשובה ${expected}, ולא ${label[1]}`,
      );
      return;
    }
    for (const part of splitAnswers(line, first)) {
      const { text: answer, marked } = takeMark(part.text);
      if (marked) current.correct.push(current.answers.length);
      current.answers.push(answer);
    }
  });
  return checkList(entries, extraErrors, strictMarks, MAX_QUESTIONS);
}

/** Editor text for one question: the question, then its answers in one line with the correct one marked. */
export const itemText = (item: QuizItem): string =>
  `${item.q}\n${item.a.map((a, i) => `${LABELS[i]}. ${a}${i === item.c ? CORRECT_MARK : ''}`).join(' ')}`;

/** Key for saved progress: the question with its answers and the correct one. */
export const itemKey = (item: QuizItem): string => itemText(item);

export const toText = (data: QuizData): string =>
  data.items.map((it, i) => `${i + 1}. ${itemText(it)}`).join('\n');

/** Validates stored or shared data by re-checking it with the same rules (without editor-only rules). */
export function deserializeQuiz(raw: unknown, version: number): QuizData | null {
  if (version !== 1) return null;
  if (typeof raw !== 'object' || raw === null) return null;
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length > STORED_MAX_QUESTIONS) return null;
  const valid = items.every((it) => {
    if (typeof it !== 'object' || it === null) return false;
    const { q, a, c } = it as Partial<QuizItem>;
    return (
      typeof q === 'string' &&
      Array.isArray(a) &&
      a.length <= MAX_ANSWERS &&
      a.every((x) => typeof x === 'string') &&
      typeof c === 'number' &&
      Number.isInteger(c) &&
      c >= 0 &&
      c < a.length
    );
  });
  if (!valid) return null;
  const entries = (items as QuizItem[]).map((it, i) => ({
    q: quizText(it.q).trim(),
    answers: it.a.map((a) => quizText(a).trim()),
    correct: [it.c],
    where: `שאלה ${i + 1}`,
  }));
  return checkList(entries, [], false, STORED_MAX_QUESTIONS).data;
}
