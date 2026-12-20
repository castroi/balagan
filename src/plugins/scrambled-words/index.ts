import type { AssignmentPlugin } from '../types';
import { deserializeWords, MAX_TILES, MAX_WORDS, parseWords, type ScrambledWordsData } from './parse';
import { isValidProgress } from './game-state';
import { mountScrambledWords } from './view';
import { doneLabel, wordCountLabel } from './text';
import { wordLang } from '../shared/letter-game/word';

export const scrambledWords: AssignmentPlugin<ScrambledWordsData> = {
  id: 'scrambled-words',
  dataVersion: 1,
  title: 'מילים מבולגנות',
  cardTiles: ['ס', 'כַּ', 'עַ'],
  editor: {
    label: 'מילים מבולגנות',
    hint:
      `מדביקים עד ${MAX_WORDS} מילים, מילה אחת בכל שורה, עם ניקוד. עד ${MAX_TILES} אותיות במילה. ` +
      'אפשר גם מילים בערבית או באנגלית; בערבית — רק מילים שהאותיות בהן לא מתחברות לאות שאחריהן (ا د ذ ر ز و), חוץ מהאחרונה.',
    placeholder: 'כַּעַס\nעָצוּב\nورد\nbook\n…',
  },
  parse: parseWords,
  toText: (data) => data.words.join('\n'),
  deserialize: deserializeWords,
  speakItems: (data) => data.words.map((word) => ({ text: word, lang: wordLang(word) })),
  summary(data, progress) {
    const total = data.words.length;
    const done = isValidProgress(progress, data.words) ? Math.min(progress.index, total) : 0;
    return { line: `${wordCountLabel(total)} · ${doneLabel(done)}`, fraction: total ? done / total : 0 };
  },
  mount: mountScrambledWords,
};
