import { describe, it, expect } from 'vitest';
import { checkWord, splitWord, wordLang } from '../../src/plugins/shared/letter-game/word';
import { createRound, placeTile } from '../../src/plugins/shared/letter-game/round';
import { deserializeWords, parseWords } from '../../src/plugins/scrambled-words/parse';
import { scrambledWords } from '../../src/plugins/scrambled-words';
import { parseConfusing } from '../../src/plugins/confusing-letters/parse';
import { normalizeByScript, textLang } from '../../src/core/scripts';
import { seededRng } from '../../src/core/rng';

const tiles = (word: string) => {
  const r = checkWord(word, true, { foreign: true });
  return 'tiles' in r ? r.tiles : r.error;
};

describe('letter-game words in other languages', () => {
  it('accepts Arabic words made of letters that do not join the next one', () => {
    for (const word of ['اور', 'دور', 'ورد', 'دورة', 'رادار', 'دود', 'زار', 'ازرار', 'درور']) {
      expect(checkWord(word, true, { foreign: true }), word).toHaveProperty('tiles');
    }
    expect(tiles('دورة')).toEqual(['د', 'و', 'ر', 'ة']);
  });

  it('allows any Arabic letter at the end, and keeps harakat with their letter', () => {
    expect(tiles('دارب')).toEqual(['د', 'ا', 'ر', 'ب']);
    expect(tiles('دَوْر')).toEqual(['دَ', 'وْ', 'ر']);
    expect(tiles('ذُرَّة')).toEqual(['ذُ', 'رَّ', 'ة']);
  });

  it('rejects an Arabic word with a joining letter before the end', () => {
    expect(tiles('كتب')).toBe(
      '"كتب": בערבית אפשר כרגע רק מילים שהאותיות בהן לא מתחברות לאות שאחריהן (ا د ذ ر ز و), חוץ מהאות האחרונה — "ك" מתחברת',
    );
    expect(tiles('بدر')).toMatch(/"ب" מתחברת$/);
  });

  it('rejects too many harakat, the tatweel and other characters in Arabic', () => {
    expect(tiles('د\u064E\u064E\u064E\u064Eر')).toBe('יותר מדי סימני ניקוד על האות "د"');
    expect(tiles('دـر')).toBe('התו "ـ" אינו אות בערבית');
    expect(tiles('در1')).toBe('התו "1" אינו אות בערבית');
  });

  it('splits English words into letters, case as typed', () => {
    expect(tiles('Book')).toEqual(['B', 'o', 'o', 'k']);
    expect(tiles("don't")).toBe('התו "\'" אינו אות באנגלית');
    expect(tiles('aa')).toBe('אי אפשר לבלגן את "aa" — צריך לפחות שתי אותיות שונות');
    expect(tiles('abcdefghijk')).toBe('"abcdefghijk" ארוכה מ-10 אותיות');
  });

  it('rejects a word in two scripts', () => {
    expect(tiles('bדר')).toBe('"bדר" — כל המילה צריכה להיות בשפה אחת');
    expect(tiles('درb')).toBe('"درb" — כל המילה צריכה להיות בשפה אחת');
  });

  it('stays Hebrew-only without `foreign`', () => {
    expect(checkWord('book', true)).toEqual({ error: 'התו "b" אינו אות עברית' });
    expect(checkWord('ورد', true)).toEqual({ error: 'התו "و" אינו אות עברית' });
  });

  it('knows the language of a word and of a text', () => {
    expect(wordLang('ورد')).toBe('ar');
    expect(wordLang('book')).toBe('en');
    expect(wordLang('כַּעַס')).toBe('he');
    expect(wordLang('123')).toBe('he');
    expect(textLang('a ב')).toBe('mixed');
    expect(splitWord('ورد')).toEqual({ ok: true, tiles: ['و', 'ر', 'د'] });
  });

  it('cleans text by its script', () => {
    expect(normalizeByScript(" ג'ירפה ")).toBe('ג׳ירפה');
    expect(normalizeByScript('don’t')).toBe("don't");
    expect(normalizeByScript('ﺩﻭﺭ')).toBe('دور');
  });
});

describe('a round with an English or Arabic word', () => {
  it('expects the letters in reading order and never starts in order', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = createRound('book', [], seededRng(seed));
      expect(r.expected).toEqual(['b', 'o', 'o', 'k']);
      expect(r.tray.map((t) => t!.text).join('')).not.toBe('book');
    }
    const ar = createRound('رادار', [], seededRng(3));
    expect(ar.expected).toEqual(['ر', 'ا', 'د', 'ا', 'ر']);
  });

  it('places identical letters interchangeably', () => {
    let r = createRound('book', [], seededRng(1));
    for (const letter of r.expected) {
      const tile = r.tray.find((t) => t && t.text === letter)!;
      const next = placeTile(r, tile.id);
      expect(next.result.kind).toBe('correct');
      r = next.round;
    }
  });
});

describe('Scrambled Words with Arabic and English', () => {
  it('reads a mixed list, each word as typed', () => {
    const r = parseWords('כַּעַס\nورد\nbook\nﺩﻭﺭ');
    expect(r.errors).toEqual([]);
    expect(r.data?.words).toEqual(['כַּעַס', 'ورد', 'book', 'دور']);
  });

  it('reports the line of a bad word', () => {
    expect(parseWords('ورد\nكتب').errors[0]).toMatch(/^שורה 2: "كتب": בערבית/);
  });

  it('reads stored and shared lists with Arabic and English words', () => {
    expect(deserializeWords({ words: ['ورد', 'book', 'כַּעַס'] }, 1)).toEqual({ words: ['ورد', 'book', 'כַּעַס'] });
    expect(deserializeWords({ words: ['كتب'] }, 1)).toBeNull();
  });

  it('offers each word for the voice test in its own language', () => {
    expect(scrambledWords.speakItems({ words: ['כַּעַס', 'ورد', 'book'] })).toEqual([
      { text: 'כַּעַס', lang: 'he' },
      { text: 'ورد', lang: 'ar' },
      { text: 'book', lang: 'en' },
    ]);
  });
});

describe('Confusing Letters stays Hebrew', () => {
  it('rejects an Arabic or English word', () => {
    expect(parseConfusing('ورد ر').data).toBeNull();
    expect(parseConfusing('book d').data).toBeNull();
  });
});
