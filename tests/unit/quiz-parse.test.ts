import { describe, it, expect } from 'vitest';
import { seededRng } from '../../src/core/rng';
import { normalizeText } from '../../src/core/unicode';
import { completeWord, newProgress } from '../../src/plugins/shared/letter-game/progress';
import { getPlugin } from '../../src/plugins/registry';
import { quiz } from '../../src/plugins/quiz';
import { spokenQuestion } from '../../src/plugins/quiz/view';
import {
  deserializeQuiz,
  itemKey,
  MAX_ANSWER_CHARS,
  MAX_QUESTION_CHARS,
  MAX_QUESTIONS,
  parseQuiz,
  STORED_MAX_QUESTIONS,
  toText,
} from '../../src/plugins/quiz/parse';

// The user's own example, with the correct answers marked.
const EXAMPLE = [
  '1. מהי "פוליס" ביוון העתיקה?',
  'א. אימפריה גדולה ב. עיר-מדינה עצמאית* ג. מקדש ד. נמל',
  '2. מהי האגורה?',
  'א. המבצר העליון ב. הכיכר הציבורית והשוק* ג. בית המשפט ד. חומת העיר',
  '3. איזה משטר התפתח באתונה?',
  'א. דמוקרטיה* ב. מונרכיה ג. תיאוקרטיה ד. קומוניזם',
].join('\n');

/** A valid quiz of `n` questions. */
const quizOf = (n: number) =>
  Array.from({ length: n }, (_, i) => `שאלה ${i + 1}?\nא. כן* ב. לא`).join('\n');

describe('quiz parse', () => {
  it('reads numbered questions with 4 answers on one line', () => {
    const r = parseQuiz(EXAMPLE);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.data!.items).toEqual([
      { q: 'מהי "פוליס" ביוון העתיקה?', a: ['אימפריה גדולה', 'עיר-מדינה עצמאית', 'מקדש', 'נמל'], c: 1 },
      { q: 'מהי האגורה?', a: ['המבצר העליון', 'הכיכר הציבורית והשוק', 'בית המשפט', 'חומת העיר'], c: 1 },
      { q: 'איזה משטר התפתח באתונה?', a: ['דמוקרטיה', 'מונרכיה', 'תיאוקרטיה', 'קומוניזם'], c: 0 },
    ]);
  });

  it('reads one answer per line, other label styles, a mark at the start, and no numbering', () => {
    const r = parseQuiz("מהי האגורה?\nא) המבצר\nב' *השוק\n(ג) בית המשפט\nד׳ החומה");
    expect(r.errors).toEqual([]);
    expect(r.data!.items).toEqual([{ q: 'מהי האגורה?', a: ['המבצר', 'השוק', 'בית המשפט', 'החומה'], c: 1 }]);
  });

  it('keeps a label-like letter inside an answer as text (labels are found only in order)', () => {
    const r = parseQuiz('מה נכון?\nא. מקום ג. שלישי ב. בית*');
    expect(r.data!.items[0].a).toEqual(['מקום ג. שלישי', 'בית']);
  });

  it('allows 2 or 3 answers', () => {
    expect(parseQuiz('האם?\nא. כן* ב. לא').errors).toEqual([]);
    expect(parseQuiz('מה?\nא. 1 ב. 2* ג. 3').data!.items[0]).toEqual({ q: 'מה?', a: ['1', '2', '3'], c: 1 });
  });

  it('needs exactly one correct answer', () => {
    expect(parseQuiz('מה?\nא. כן ב. לא').errors).toEqual(['שאלה 1: לא סומנה תשובה נכונה — הוסיפו * בסוף התשובה הנכונה']);
    expect(parseQuiz('מה?\nא. כן* ב. לא*').errors).toEqual(['שאלה 1: סומנו 2 תשובות נכונות — אפשר רק אחת']);
  });

  it('needs at least 2 answers, and answers after a question', () => {
    expect(parseQuiz('מה?').errors).toEqual(['שאלה 1: אין תשובות — כתבו 2–4 תשובות בשורה שמתחילה ב-א.']);
    expect(parseQuiz('מה?\nא. כן*').errors).toEqual(['שאלה 1: רק תשובה אחת — כתבו 2–4 תשובות בשורה שמתחילה ב-א.']);
    expect(parseQuiz('א. כן* ב. לא').errors).toEqual(['שורה 1: תשובות בלי שאלה — כתבו את השאלה בשורה שלפניהן']);
  });

  it('reports answers out of order, or more than 4', () => {
    expect(parseQuiz('מה?\nא. כן*\nג. לא').errors).toContain('שורה 3: ציפינו לתשובה ב, ולא ג');
    expect(parseQuiz('מה?\nא. 1* ב. 2 ג. 3 ד. 4\nא. 5 ב. 6').errors).toEqual([
      'שורה 3: תשובות בלי שאלה — כתבו את השאלה בשורה שלפניהן',
    ]);
    // A 5th answer is reported, on one line or on its own line — never joined to answer ד.
    expect(parseQuiz('מה?\nא. 1* ב. 2 ג. 3 ד. 4 ה. 5').errors).toEqual(['שאלה 1: 5 תשובות, אפשר עד 4']);
    expect(parseQuiz('מה?\nא. 1* ב. 2 ג. 3 ד. 4\nה. 5').errors).toEqual(['שאלה 1: 5 תשובות, אפשר עד 4']);
    expect(parseQuiz('מה?\nא. 1* ב. 2 ג. 3 ד. 4 ה. 5 ו. 6\nז. 7').errors).toContain('שאלה 1: 6 תשובות, אפשר עד 4');
  });

  it('reports an empty or repeated answer', () => {
    expect(parseQuiz('מה?\nא. ב. לא*').errors).toContain('שאלה 1: תשובה א ריקה');
    expect(parseQuiz('מה?\nא. כן* ב. כן').errors).toEqual(['שאלה 1: התשובה "כן" מופיעה פעמיים']);
  });

  it('limits the number of questions and the length of each text', () => {
    expect(parseQuiz(quizOf(MAX_QUESTIONS)).errors).toEqual([]);
    expect(parseQuiz(quizOf(MAX_QUESTIONS + 1)).errors).toEqual([`אפשר עד ${MAX_QUESTIONS} שאלות (הוזנו ${MAX_QUESTIONS + 1})`]);
    const longQ = 'א'.repeat(MAX_QUESTION_CHARS + 1);
    expect(parseQuiz(`${longQ}\nא. כן* ב. לא`).errors).toEqual([`שאלה 1: "${longQ}" ארוך מ-${MAX_QUESTION_CHARS} תווים`]);
    const longA = 'ב'.repeat(MAX_ANSWER_CHARS + 1);
    expect(parseQuiz(`מה?\nא. ${longA}* ב. לא`).errors).toEqual([`שאלה 1, תשובה א: "${longA}" ארוך מ-${MAX_ANSWER_CHARS} תווים`]);
    // Niqqud doesn't count toward the length.
    expect(parseQuiz(`${normalizeText('שָׁ').repeat(MAX_QUESTION_CHARS)}\nא. כן* ב. לא`).errors).toEqual([]);
  });

  it('reports text without letters, invisible characters and stray niqqud', () => {
    expect(parseQuiz('???\nא. כן* ב. לא').errors).toEqual(['שאלה 1: בשאלה אין אותיות']);
    expect(parseQuiz('מה?\nא. כן* ב. \uE000לא').errors).toEqual(['שאלה 1, תשובה ב: התו U+E000 לא מתאים לטקסט']);
    expect(parseQuiz('מה \u05B8?\nא. כן* ב. לא').errors).toEqual(['שאלה 1: סימן ניקוד U+05B8 בלי אות']);
    // Invisible direction marks from copying are removed, not reported.
    expect(parseQuiz('מה\u200F?\nא. כן* ב. לא').errors).toEqual([]);
  });

  it('starts a question with a geresh letter (ג׳ירפה is not answer ג), and warns about a repeated question', () => {
    const r = parseQuiz("ג'ירפה?\nא. כן* ב. לא\nג'ירפה?\nא. כן ב. לא*");
    expect(r.data!.items[0].q).toBe('ג׳ירפה?');
    expect(r.warnings).toEqual(['שאלות שמופיעות פעמיים: ג׳ירפה?']);
  });

  it('keeps a number that starts the question', () => {
    expect(parseQuiz('3.14 הוא?\nא. פאי* ב. אפס').data!.items[0].q).toBe('3.14 הוא?');
    expect(parseQuiz('12) 3.14 הוא?\nא. פאי* ב. אפס').data!.items[0].q).toBe('3.14 הוא?');
  });

  it('a quote mark stays an apostrophe; an apostrophe after a Hebrew letter is a geresh', () => {
    const r = parseQuiz("מהי 'פוליס'?\nא) 'עיר' ומדינה* ב' צ'יפס");
    expect(r.errors).toEqual([]);
    expect(r.data!.items[0]).toEqual({ q: "מהי 'פוליס'?", a: ["'עיר' ומדינה", 'צ׳יפס'], c: 0 });
    // Curly quotes too; a geresh word inside quotes stays a geresh.
    expect(parseQuiz('מה זה ‘ג’ירפה’?\nא. חיה* ב. צמח').data!.items[0].q).toBe("מה זה 'ג׳ירפה'?");
    expect(parseQuiz("מי זה צ'רצ'יל?\nא. מדינאי* ב. צייר").data!.items[0].q).toBe('מי זה צ׳רצ׳יל?');
  });

  it('allows only Hebrew letters (a foreign word must not be read by the Hebrew voice)', () => {
    const hint = 'בחידון רק עברית (מילים בשפה אחרת: "איך אומרים?")';
    expect(parseQuiz("איך אומרים כלב?\nא. dog* ב. cat").errors).toEqual([
      `שאלה 1, תשובה א: התו "d" אינו אות עברית — ${hint}`,
      `שאלה 1, תשובה ב: התו "c" אינו אות עברית — ${hint}`,
    ]);
    expect(parseQuiz("What's this?\nא. כן* ב. לא").errors).toEqual([`שאלה 1: התו "W" אינו אות עברית — ${hint}`]);
    expect(parseQuiz('מה זה خال?\nא. דוד* ב. לא').errors).toEqual([`שאלה 1: התו "خ" אינו אות עברית — ${hint}`]);
  });

  it('round-trips through the editor text', () => {
    const data = parseQuiz(EXAMPLE).data!;
    expect(toText(data)).toBe(EXAMPLE);
    const quoted = parseQuiz("מהי 'פוליס'?\nא. 'עיר'* ב. צ'יפס").data!;
    expect(parseQuiz(toText(quoted)).data).toEqual(quoted);
    expect(deserializeQuiz(JSON.parse(JSON.stringify(quoted)), 1)).toEqual(quoted);
    expect(parseQuiz(toText(data)).data).toEqual(data);
  });
});

describe('quiz deserialize', () => {
  const good = parseQuiz(EXAMPLE).data!;

  it('accepts its own data', () => {
    expect(deserializeQuiz(JSON.parse(JSON.stringify(good)), 1)).toEqual(good);
    expect(quiz.deserialize(good, 1)).toEqual(good);
  });

  it('rejects other versions and wrong shapes', () => {
    expect(deserializeQuiz(good, 2)).toBeNull();
    expect(deserializeQuiz(null, 1)).toBeNull();
    expect(deserializeQuiz({ items: 'x' }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['כן', 'לא'], c: 2 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['כן', 'לא'], c: 0.5 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['כן', 1], c: 0 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['1', '2', '3', '4', '5'], c: 0 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['כן'], c: 0 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [{ q: 'מה?', a: ['כן', 'כן'], c: 0 }] }, 1)).toBeNull();
    expect(deserializeQuiz({ items: [] }, 1)).toBeNull();
    // A line break inside a stored question would split it in the editor.
    expect(deserializeQuiz({ items: [{ q: 'מה\nזה?', a: ['כן', 'לא'], c: 0 }] }, 1)).toBeNull();
  });

  it('checks stored data against the safety cap, not the editor limit', () => {
    const many = parseQuiz(quizOf(MAX_QUESTIONS)).data!.items;
    const more = [...many, ...many].map((it, i) => ({ ...it, q: `${i}?` }));
    expect(deserializeQuiz({ items: more }, 1)!.items).toHaveLength(2 * MAX_QUESTIONS);
    const tooMany = Array.from({ length: STORED_MAX_QUESTIONS + 1 }, (_, i) => ({ q: `${i}?`, a: ['כן', 'לא'], c: 0 }));
    expect(deserializeQuiz({ items: tooMany }, 1)).toBeNull();
  });

  it('doesn\'t apply editor-only niqqud rules to stored data', () => {
    const over = `ש${'\u05B8'.repeat(5)}`;
    expect(parseQuiz(`${over}?\nא. כן* ב. לא`).data).toBeNull();
    expect(deserializeQuiz({ items: [{ q: `${over}?`, a: ['כן', 'לא'], c: 0 }] }, 1)).not.toBeNull();
  });
});

describe('quiz plugin', () => {
  const data = parseQuiz(EXAMPLE).data!;

  it('is registered last, with a stable id', () => {
    expect(getPlugin('quiz')).toBe(quiz);
    expect(quiz.dataVersion).toBe(1);
    expect(quiz.title).toBe('חידון');
  });

  it('has a valid placeholder and counts questions', () => {
    expect(quiz.parse(quiz.editor.placeholder.replace('…', '')).errors).toEqual([]);
    expect(quiz.countLabel!(1)).toBe('שאלה אחת');
    expect(quiz.countLabel!(30)).toBe('30 שאלות');
  });

  it('offers the questions for the voice test', () => {
    expect(quiz.speakItems(data)).toEqual(data.items.map((it) => it.q));
  });

  it('summarises saved progress, keyed by the full questions', () => {
    expect(quiz.summary(data, undefined)).toEqual({ line: '3 שאלות · 0 הושלמו', fraction: 0 });
    const p = completeWord(newProgress(data.items.map(itemKey), seededRng(1)), 10);
    expect(quiz.summary(data, p)).toEqual({ line: '3 שאלות · 1 הושלמה', fraction: 1 / 3 });
    // Changing which answer is correct starts a fresh round.
    const changed = parseQuiz(EXAMPLE.replace('א. דמוקרטיה* ב. מונרכיה', 'א. דמוקרטיה ב. מונרכיה*')).data!;
    expect(quiz.summary(changed, p).fraction).toBe(0);
  });

  it('reads the question, then each answer after its letter', () => {
    expect(spokenQuestion('מהי האגורה?', ['השוק', 'המבצר'])).toBe('מהי האגורה? א: השוק. ב: המבצר.');
  });
});
