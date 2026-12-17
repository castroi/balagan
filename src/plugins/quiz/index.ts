import type { AssignmentPlugin } from '../types';
import { isValidProgress } from '../shared/letter-game/progress';
import { doneLabel, questionCountLabel } from '../shared/letter-game/text';
import {
  CORRECT_MARK,
  deserializeQuiz,
  itemKey,
  MAX_ANSWER_CHARS,
  MAX_QUESTION_CHARS,
  MAX_QUESTIONS,
  parseQuiz,
  toText,
  type QuizData,
} from './parse';
import { previewQuiz } from './preview';
import { mountQuizGame } from './view';

/** Saved progress is keyed by each full question (with its answers), so changing one starts a new round. */
const keys = (data: QuizData) => data.items.map(itemKey);

export const quiz: AssignmentPlugin<QuizData> = {
  id: 'quiz',
  dataVersion: 1,
  title: 'חידון',
  cardTiles: ['א', 'ב', 'ג'],
  editor: {
    label: 'חידון',
    hint:
      `שאלה בשורה, ובשורה שאחריה 2–4 תשובות: א. … ב. … ג. … ד. … — ` +
      `סמנו את התשובה הנכונה ב-${CORRECT_MARK} בסופה. ` +
      `עד ${MAX_QUESTIONS} שאלות; עד ${MAX_QUESTION_CHARS} תווים בשאלה ו-${MAX_ANSWER_CHARS} בתשובה.`,
    placeholder:
      '1. מהי האגורה?\nא. המבצר העליון ב. הכיכר הציבורית והשוק* ג. בית המשפט ד. חומת העיר\n' +
      '2. איזה משטר התפתח באתונה?\nא. דמוקרטיה* ב. מונרכיה ג. תיאוקרטיה ד. קומוניזם\n…',
  },
  countLabel: questionCountLabel,
  parse: parseQuiz,
  toText,
  deserialize: deserializeQuiz,
  speakItems: (data) => data.items.map((it) => it.q),
  summary(data, progress) {
    const total = data.items.length;
    const done = isValidProgress(progress, keys(data)) ? Math.min(progress.index, total) : 0;
    return { line: `${questionCountLabel(total)} · ${doneLabel(done)}`, fraction: total ? done / total : 0 };
  },
  preview: previewQuiz,
  mount: (container, data, ctx) => mountQuizGame(container, data.items, keys(data), ctx),
};
