import { cleanText } from '../../core/unicode';
import type { ParseResult } from '../types';

/** The tables that can be practised: products up to 10 × 10 = 100. */
export const MIN_TABLE = 1;
export const MAX_TABLE = 10;

export interface MultiplicationData {
  /** The tables, in the order they are learned (e.g. [2, 10, 5]). */
  tables: number[];
}

const isTable = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= MIN_TABLE && n <= MAX_TABLE;

/** Numbers from 1 to 10, separated by spaces, commas, semicolons or new lines, in learning order. */
export function parseTables(text: string): ParseResult<MultiplicationData> {
  const tokens = cleanText(text)
    .split(/[\s,;]+/)
    .filter((t) => t.length > 0);
  const errors: string[] = [];
  const warnings: string[] = [];
  const tables: number[] = [];
  for (const token of tokens) {
    const n = /^\d{1,2}$/.test(token) ? Number(token) : NaN;
    if (!isTable(n)) {
      errors.push(`"${token}" אינו מספר מ-${MIN_TABLE} עד ${MAX_TABLE} — כתבו מספרים עם פסיק או רווח ביניהם, למשל 2, 10, 5`);
    } else if (tables.includes(n)) {
      warnings.push(`המספר ${n} מופיע פעמיים — נשמר פעם אחת`);
    } else {
      tables.push(n);
    }
  }
  if (tokens.length === 0) errors.push('לא הוזנו מספרים');
  return { data: errors.length ? null : { tables }, errors, warnings };
}

export const toText = (data: MultiplicationData): string => data.tables.join(', ');

/** Validates stored or shared data. */
export function deserializeTables(raw: unknown, version: number): MultiplicationData | null {
  if (version !== 1) return null;
  if (typeof raw !== 'object' || raw === null) return null;
  const tables = (raw as { tables?: unknown }).tables;
  if (!Array.isArray(tables) || tables.length === 0 || !tables.every(isTable)) return null;
  if (new Set(tables).size !== tables.length) return null;
  return { tables: [...tables] };
}
