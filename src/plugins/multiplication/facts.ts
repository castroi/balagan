/** Multiplication facts: which ones a list of tables holds, how each is explained, and its close wrong answers. */
import { shuffle } from '../../core/shuffle';
import type { Rng } from '../../core/rng';

/** a × b: `a` groups of `b`. */
export interface Fact {
  /** The same for 6×8 and 8×6 (smaller number first): learning one is learning both. */
  key: string;
  a: number;
  b: number;
}

/**
 * The order facts of one table are introduced: first the ones a child can add up (up to 5 groups),
 * then 10, then the ones built from those (6 = 5 + 1, 9 = 10 − 1, 7 = 5 + 2, 8 = 4 + 4).
 */
const GROUPS_ORDER = [1, 2, 3, 4, 5, 10, 6, 9, 7, 8];

export const factKey = (a: number, b: number): string => `${Math.min(a, b)}x${Math.max(a, b)}`;

/** Every fact of the tables once, in learning order; a fact shared by two tables belongs to the first. */
export function factsOf(tables: readonly number[]): Fact[] {
  const facts = new Map<string, Fact>();
  for (const b of tables) {
    for (const a of GROUPS_ORDER) {
      const key = factKey(a, b);
      if (!facts.has(key)) facts.set(key, { key, a, b });
    }
  }
  return [...facts.values()];
}

/** For 6 groups or more: how many groups the easy part has (the rest are drawn differently). */
const EASY_GROUPS: Record<number, number> = { 6: 5, 7: 5, 8: 4, 10: 5 };

/** How many of the groups are the easy part of the hint ("5 × 8 + 8" → 5); all of them when it's plain adding. */
export const easyGroups = (a: number): number => EASY_GROUPS[a] ?? a;

/** How to work out a × b from what's already known, without the answer. */
export function hintFor(a: number, b: number): string {
  if (a === 1) return `1 × ${b}`;
  if (a <= 5) return Array.from({ length: a }, () => String(b)).join(' + ');
  if (a === 9) return `10 × ${b} − ${b}`;
  const easy = easyGroups(a);
  const rest = a - easy;
  return `${easy} × ${b} + ${rest === 1 ? b : `${rest} × ${b}`}`;
}

export const OPTION_COUNT = 4;

/**
 * The right answer among 4, in random order. The wrong ones are real mistakes: one group too many
 * or too few, or adding instead of multiplying (3 × 4 → 7).
 */
export function optionsFor(a: number, b: number, rng: Rng): number[] {
  const right = a * b;
  const usable = (n: number) => n > 0 && n <= 100 && n !== right;
  const close = [a * (b - 1), a * (b + 1), (a - 1) * b, (a + 1) * b, a + b];
  // Only small or very large products (1 × 1, 10 × 10) need these.
  const fallback = [right + 1, right + 2, right - 10, right + 3, right - 1];
  const wrong = [...new Set([...shuffle(close, rng), ...fallback].filter(usable))].slice(0, OPTION_COUNT - 1);
  return shuffle([right, ...wrong], rng);
}
