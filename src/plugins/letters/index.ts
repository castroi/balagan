import type { AssignmentPlugin } from '../types';
import { isValidProgress } from '../shared/letter-game/progress';
import { doneLabel, letterCountLabel } from '../shared/letter-game/text';
import { mountChooseGame, type ChooseTexts } from '../choose-word/view';
import {
  deserializeLetters,
  itemLang,
  itemLine,
  MAX_LETTERS,
  MAX_WRONG,
  parseLetters,
  toText,
  type LettersData,
} from './parse';
import { previewLetters } from './preview';

/** Saved progress is keyed by each full line, so changing a letter's options starts a new round. */
const keys = (data: LettersData) => data.items.map(itemLine);

const LETTER_TEXTS: ChooseTexts = {
  count: letterCountLabel,
  position: (index, total) => `אות ${index} מתוך ${total}`,
  speaker: 'לשמוע את האות',
  done: (n) => (n === 1 ? 'השלמת את האות' : `השלמת את כל ${n} האותיות`),
};

export const letters: AssignmentPlugin<LettersData> = {
  id: 'letters',
  dataVersion: 1,
  title: 'איזו אות?',
  cardTiles: ['ב', '/', 'כ'],
  editor: {
    label: 'איזו אות?',
    hint:
      `בכל שורה: האות הנכונה ראשונה (מימין), ואחריה 1–${MAX_WRONG} אותיות שגויות, מופרדות ברווח — בעברית, בערבית או באנגלית. ` +
      'בסוף השורה, בסוגריים, אפשר לכתוב מה הקול יגיד (שם האות), באותה שפה; בלי סוגריים הקול יקרא את האות עצמה. ' +
      `עד ${MAX_LETTERS} שורות.`,
    placeholder: 'ذ د ز ر (ذال)\nb d p q\nבּ כּ פּ (בֵּית)\n…',
  },
  countLabel: letterCountLabel,
  parse: parseLetters,
  toText,
  deserialize: deserializeLetters,
  speakItems: (data) => data.items.map((it) => ({ text: it.s ?? it.l, lang: itemLang(it) })),
  summary(data, progress) {
    const total = data.items.length;
    const done = isValidProgress(progress, keys(data)) ? Math.min(progress.index, total) : 0;
    return { line: `${letterCountLabel(total)} · ${doneLabel(done)}`, fraction: total ? done / total : 0 };
  },
  preview: previewLetters,
  mount: (container, data, ctx) =>
    mountChooseGame(
      container,
      data.items.map((it) => ({ word: it.l, wrong: it.w, say: it.s, lang: itemLang(it) })),
      keys(data),
      ctx,
      { className: 'letters', texts: LETTER_TEXTS },
    ),
};
