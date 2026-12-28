import type { AssignmentPlugin } from '../types';
import { factsOf } from './facts';
import { deserializeTables, MAX_TABLE, MIN_TABLE, parseTables, toText, type MultiplicationData } from './parse';
import { previewTables } from './preview';
import { knownCount, savedLevels } from './round';
import { mountMultiplicationGame } from './view';

export const multiplication: AssignmentPlugin<MultiplicationData> = {
  id: 'multiplication',
  dataVersion: 1,
  title: 'כפל וחילוק',
  // Laid out from right to left, so it reads 6 × 8.
  cardTiles: ['8', '×', '6'],
  editor: {
    label: 'כפל וחילוק',
    hint:
      `אילו כפולות לומדים? מספרים מ-${MIN_TABLE} עד ${MAX_TABLE}, לפי סדר הלימוד, עם פסיק או רווח ביניהם. ` +
      'האפליקציה בונה את השאלות: קודם ציור ו-4 תשובות, אחר כך כתיבת התשובה, ובסוף חילוק. ' +
      'אפשר להוסיף מספרים בהמשך — מה שהילד כבר יודע נשמר ("ניקוי" מוחק גם את זה).',
    placeholder: '2, 10, 5',
  },
  countLabel: (n) => (n === 1 ? 'כפולה אחת' : `${n} כפולות`),
  parse: parseTables,
  toText,
  deserialize: deserializeTables,
  speakItems: (data) => data.tables.map((t) => `3 כפול ${t}`),
  summary(data, progress) {
    const facts = factsOf(data.tables);
    const known = knownCount(facts, savedLevels(progress));
    return { line: `יודעים ${known} מתוך ${facts.length} תרגילים`, fraction: known / facts.length };
  },
  preview: previewTables,
  mount: (container, data, ctx) => mountMultiplicationGame(container, data.tables, ctx),
};
