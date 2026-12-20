import { describe, it, expect } from 'vitest';
import { normalizeText } from '../../src/core/unicode';
import {
  deserializeLetters,
  itemLang,
  itemLine,
  letterLang,
  MAX_LETTERS,
  MAX_SAY_CHARS,
  parseLetters,
  STORED_MAX_LETTERS,
  toText,
} from '../../src/plugins/letters/parse';
import { letters } from '../../src/plugins/letters';
import { getPlugin, PLUGINS } from '../../src/plugins/registry';
import { completeWord, newProgress } from '../../src/plugins/shared/letter-game/progress';
import { seededRng } from '../../src/core/rng';

const n = normalizeText;

describe('letters editor', () => {
  it('reads Arabic letters, the right one first, with the spoken name in parentheses', () => {
    const r = parseLetters('ذ د ز ر (ذال)');
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.data?.items).toEqual([{ l: 'ذ', w: ['د', 'ز', 'ر'], s: 'ذال' }]);
  });

  it('reads English and Hebrew lines in the same list, each in its own language', () => {
    const r = parseLetters('b d p q\nבּ כּ פּ (בֵּית)\nا ر');
    expect(r.errors).toEqual([]);
    const items = r.data!.items;
    expect(items[0]).toEqual({ l: 'b', w: ['d', 'p', 'q'] });
    expect(items[1]).toEqual({ l: n('בּ'), w: [n('כּ'), n('פּ')], s: n('בֵּית') });
    expect(items.map(itemLang)).toEqual(['en', 'he', 'ar']);
  });

  it('accepts the same separators as Choose Word', () => {
    for (const text of ['b d,p', 'b, d, p', 'b. d. p', 'b | d | p', 'b;d;p', 'b  d\tp', 'b d/p', 'b d-p', 'b،d،p']) {
      expect(parseLetters(text).data?.items[0]).toEqual({ l: 'b', w: ['d', 'p'] });
    }
  });

  it('keeps upper and lower case apart', () => {
    expect(parseLetters('B b D').data?.items[0]).toEqual({ l: 'B', w: ['b', 'D'] });
  });

  it('keeps niqqud, harakat and the geresh with their letter', () => {
    const r = parseLetters("ג' ג ז\nبَ بِ بُ");
    expect(r.errors).toEqual([]);
    expect(r.data?.items[0]).toEqual({ l: 'ג׳', w: ['ג', 'ז'] });
    expect(r.data?.items[1].l).toBe('بَ');
  });

  it('turns Arabic presentation forms (from PDFs) into the regular letters', () => {
    expect(parseLetters('ﺫ ﺩ').data?.items[0]).toEqual({ l: 'ذ', w: ['د'] });
  });

  it('rejects more than one letter per option', () => {
    expect(parseLetters('בא ג').errors).toEqual(['שורה 1: "בא" — כתבו אות אחת בכל פעם, עם רווח בין האותיות']);
    expect(parseLetters('ab c').errors).toEqual(['שורה 1: "ab" — כתבו אות אחת בכל פעם, עם רווח בין האותיות']);
    expect(parseLetters('لا ر').errors).toEqual(['שורה 1: "لا" — כתבו אות אחת בכל פעם, עם רווח בין האותיות']);
  });

  it('rejects mixed languages on one line, digits and other characters', () => {
    expect(parseLetters('b ب').errors).toEqual(['שורה 1: כל האותיות בשורה צריכות להיות באותה שפה (עברית, ערבית או אנגלית)']);
    expect(parseLetters('א b').errors).toEqual(['שורה 1: כל האותיות בשורה צריכות להיות באותה שפה (עברית, ערבית או אנגלית)']);
    expect(parseLetters('1 2').errors).toEqual(['שורה 1: "1" אינו אות בעברית, בערבית או באנגלית']);
    expect(parseLetters('b 1').errors).toEqual(['שורה 1: "1" אינו אות באנגלית']);
    expect(parseLetters('א 1').errors).toEqual(['שורה 1: התו "1" אינו אות עברית']);
    expect(parseLetters('ب ـ').errors).toEqual(['שורה 1: "ـ" אינו אות בערבית']);
  });

  it('rejects a stray niqqud mark and too many marks', () => {
    expect(parseLetters('\u05B8 ב').errors).toEqual(['שורה 1: סימן ניקוד U+05B8 בלי אות']);
    expect(parseLetters('ב\u05B8\u05B8 ג').errors).toEqual(['שורה 1: יותר מדי סימני ניקוד על האות "ב"']);
    expect(parseLetters('ب\u064E\u064E\u064E\u064E ت').errors).toEqual(['שורה 1: "ب\u064E\u064E\u064E\u064E" אינו אות בערבית']);
  });

  it('needs 1 to 3 wrong letters; one gives a warning', () => {
    expect(parseLetters('b').errors).toEqual(['שורה 1: אין אותיות שגויות ל"b" — כתבו לפחות אחת']);
    expect(parseLetters('b c d e f').errors).toEqual(['שורה 1: 4 אותיות שגויות, אפשר עד 3 — מחקו אות אחת']);
    expect(parseLetters('b c d e f g').errors).toEqual(['שורה 1: 5 אותיות שגויות, אפשר עד 3 — מחקו 2 אותיות']);
    const one = parseLetters('b d');
    expect(one.data).not.toBeNull();
    expect(one.warnings).toEqual(['שורה 1: רק אות שגויה אחת — הילד יבחר בין 2 אותיות']);
  });

  it('drops a wrong letter equal to the right one or repeated, with a warning', () => {
    const r = parseLetters('b b d d p');
    expect(r.data?.items[0]).toEqual({ l: 'b', w: ['d', 'p'] });
    expect(r.warnings).toEqual(['שורה 1: "b" זהה לאות הנכונה — לא תוצג', 'שורה 1: "d" מופיעה פעמיים — תוצג פעם אחת']);
  });

  it('warns when only some letters of a line have niqqud', () => {
    expect(parseLetters('בּ כ ג').warnings).toEqual(['שורה 1: רק לחלק מהאותיות יש ניקוד — כך קל לזהות את התשובה']);
  });

  it('warns about a letter that repeats across lines', () => {
    expect(parseLetters('b d q\nb p q').warnings).toEqual(['אותיות שמופיעות פעמיים: b']);
  });

  it('checks the spoken text: same language, one pair of parentheses at the end, length', () => {
    expect(parseLetters('b d (bee)').data?.items[0].s).toBe('bee');
    expect(parseLetters("b d (don't)").data?.items[0].s).toBe("don't");
    expect(parseLetters('b d (בי)').errors).toEqual(['שורה 1: מה שבסוגריים צריך להיות באנגלית, כמו האותיות']);
    expect(parseLetters('ذ د ()').errors).toEqual(['שורה 1: סוגריים ריקים — כתבו בהם מה הקול יגיד, או מחקו אותם']);
    expect(parseLetters('b (bee) d').errors).toContain('שורה 1: סוגריים רק פעם אחת, בסוף השורה — למה שהקול יגיד');
    expect(parseLetters('b d (bee) (bee)').errors).toContain('שורה 1: סוגריים רק פעם אחת, בסוף השורה — למה שהקול יגיד');
    expect(parseLetters('b d (b1)').errors).toEqual(['שורה 1: בסוגריים: התו "1" לא שייך לאנגלית']);
    expect(parseLetters('ב כ (ב1)').errors).toEqual(['שורה 1: בסוגריים: התו "1" לא שייך לעברית']);
    expect(parseLetters(`b d (${'x'.repeat(MAX_SAY_CHARS + 1)})`).errors[0]).toMatch(/ארוך מ-20 תווים/);
    expect(parseLetters(`b d (${'x'.repeat(MAX_SAY_CHARS)})`).errors).toEqual([]);
    expect(parseLetters(`ب ت (${'ب\u064E\u064B\u064F\u064C\u0650\u064D\u0651\u0652\u0653\u0654\u0655\u0656'.repeat(20)})`).errors).toEqual([
      'שורה 1: בסוגריים יש יותר מדי סימני ניקוד',
    ]);
  });

  it('reads a long line of spaces quickly (no regex backtracking)', () => {
    const t = Date.now();
    expect(parseLetters(`b${' '.repeat(50_000)}d (x`).errors.length).toBeGreaterThan(0);
    expect(Date.now() - t).toBeLessThan(500);
  });

  it('limits the list to 20 lines', () => {
    const line = 'b d';
    expect(parseLetters(Array(MAX_LETTERS).fill(line).join('\n')).errors).toEqual([]);
    expect(parseLetters(Array(MAX_LETTERS + 1).fill(line).join('\n')).errors).toEqual(['אפשר עד 20 שורות (הוזנו 21)']);
  });

  it('reports an empty list', () => {
    expect(parseLetters('  \n ').errors).toEqual(['לא הוזנו אותיות']);
  });

  it('writes the editor text back, the same line it reads', () => {
    const r = parseLetters('ذ, د ز (ذال)\nb d');
    expect(toText(r.data!)).toBe('ذ د ز (ذال)\nb d');
    expect(parseLetters(toText(r.data!)).data).toEqual(r.data);
    expect(itemLine({ l: 'b', w: ['d'] })).toBe('b d');
  });

  it('tells the language of a text by its letters', () => {
    expect(letterLang('ב')).toBe('he');
    expect(letterLang('ب')).toBe('ar');
    expect(letterLang('b')).toBe('en');
    expect(letterLang('bب')).toBe('mixed');
    expect(letterLang('בb')).toBe('mixed');
    expect(letterLang('1')).toBeNull();
  });
});

describe('letters stored and shared data', () => {
  it('reads back what the editor saves', () => {
    const data = parseLetters('ذ د ز ر (ذال)\nb d\nבּ כּ').data!;
    expect(deserializeLetters(JSON.parse(JSON.stringify(data)), 1)).toEqual(data);
  });

  it('rejects other versions and wrong shapes', () => {
    expect(deserializeLetters({ items: [{ l: 'b', w: ['d'] }] }, 2)).toBeNull();
    for (const raw of [null, 'x', {}, { items: 'x' }, { items: [null] }, { items: [{ l: 1, w: [] }] }, { items: [{ l: 'b', w: 'd' }] }, { items: [{ l: 'b', w: [1] }] }, { items: [{ l: 'b', w: ['d'], s: 3 }] }]) {
      expect(deserializeLetters(raw, 1)).toBeNull();
    }
  });

  it('rejects invalid content without throwing', () => {
    for (const items of [[], [{ l: '', w: ['d'] }], [{ l: 'b', w: [''] }], [{ l: 'b', w: [] }], [{ l: 'ab', w: ['d'] }], [{ l: 'b', w: ['ب'] }], [{ l: 'b', w: ['d'], s: '' }], [{ l: 'b', w: ['d'], s: '<img>' }]]) {
      expect(deserializeLetters({ items }, 1)).toBeNull();
    }
  });

  it('rejects oversized lists and strings before checking them', () => {
    const long = 'ב' + '\u05B8'.repeat(256);
    expect(deserializeLetters({ items: [{ l: long, w: ['ג'] }] }, 1)).toBeNull();
    expect(deserializeLetters({ items: [{ l: 'b', w: Array(7).fill('d') }] }, 1)).toBeNull();
    expect(deserializeLetters({ items: [{ l: 'b', w: ['d'], s: 'x'.repeat(257) }] }, 1)).toBeNull();
  });

  it('loads every spoken text the editor accepts, even fully vowelled at the length limit', () => {
    const hebrew = parseLetters(`ב כ (${'שָּׁ'.repeat(20)})`);
    const arabic = parseLetters(`ب ت (${'بَّ'.repeat(20)})`);
    for (const r of [hebrew, arabic]) {
      expect(r.errors).toEqual([]);
      expect(deserializeLetters(JSON.parse(JSON.stringify(r.data)), 1)).toEqual(r.data);
    }
    // The editor's worst case: 4 marks on each of 20 Hebrew letters.
    const marks = '\u05B0\u05B4\u05BC\u05C1';
    const heavy = { items: [{ l: 'ב', w: ['כ'], s: `ש${marks}`.repeat(20) }] };
    expect(deserializeLetters(heavy, 1)).not.toBeNull();
  });

  it('does not apply editor-only rules, and loads lists up to the safety cap', () => {
    // Repeated marks are an editor rule.
    expect(deserializeLetters({ items: [{ l: 'ב\u05B8\u05B8', w: ['ג'] }] }, 1)).not.toBeNull();
    const many = Array.from({ length: STORED_MAX_LETTERS }, () => ({ l: 'b', w: ['d'] }));
    expect(deserializeLetters({ items: many }, 1)?.items).toHaveLength(STORED_MAX_LETTERS);
    expect(deserializeLetters({ items: [...many, { l: 'b', w: ['d'] }] }, 1)).toBeNull();
  });
});

describe('letters plugin', () => {
  it('is registered last, with a stable id', () => {
    expect(getPlugin('letters')).toBe(letters);
    expect(PLUGINS.at(-1)).toBe(letters);
  });

  it('offers each line for the voice test in its own language', () => {
    const data = parseLetters('ذ د (ذال)\nb d\nב כ').data!;
    expect(letters.speakItems(data)).toEqual([
      { text: 'ذال', lang: 'ar' },
      { text: 'b', lang: 'en' },
      { text: 'ב', lang: 'he' },
    ]);
  });

  it('counts letters and done items', () => {
    const data = parseLetters('ذ د\nb d').data!;
    const keys = data.items.map(itemLine);
    expect(letters.countLabel?.(1)).toBe('אות אחת');
    expect(letters.summary(data, null)).toEqual({ line: '2 אותיות · 0 הושלמו', fraction: 0 });
    const progress = completeWord(newProgress(keys, seededRng(1)), 10);
    expect(letters.summary(data, progress)).toEqual({ line: '2 אותיות · 1 הושלמה', fraction: 0.5 });
  });
});
