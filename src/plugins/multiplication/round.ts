/**
 * What the child knows, and which questions a round asks. Pure logic, no DOM.
 *
 * Each fact climbs one ladder: choose the answer with a picture (0), choose without it (1),
 * type the answer (2), the matching division (3), and then review of both (4).
 */
import { shuffle } from '../../core/shuffle';
import type { Rng } from '../../core/rng';
import { factsOf, type Fact } from './facts';

export const ROUND_LENGTH = 10;
/** New or weak facts in one round; the next ones wait until these are known. */
export const MAX_LEARNING = 3;
/** Questions about known facts in a round, once there are enough of them. */
export const MAX_KNOWN = 7;
/** Of those, first turns at division. */
const MAX_FIRST_DIVISION = 4;
/** A missed fact comes back this many questions later (2 near the end of the round). */
const RETURN_AFTER = 3;

export const LEVEL = { picture: 0, choose: 1, type: 2, divide: 3, review: 4 } as const;

export type Levels = Record<string, number>;
export type Kind = 'picture' | 'choose' | 'type' | 'divide';

export interface QueuedQuestion {
  /** The fact's key. */
  k: string;
  /** Asked as division, if the fact is still known when its turn comes. */
  d?: boolean;
}

export interface MultiplicationProgress {
  /** Fingerprint of the tables this round belongs to. */
  fp: string;
  queue: QueuedQuestion[];
  index: number;
  roundPoints: number;
  done: boolean;
  /** Kept from round to round, also when the tables change. */
  levels: Levels;
}

export const levelOf = (levels: Levels, key: string): number => levels[key] ?? LEVEL.picture;

/** Known: the answer was typed without a mistake. */
export const isKnown = (levels: Levels, key: string): boolean => levelOf(levels, key) >= LEVEL.divide;

const fingerprint = (tables: readonly number[]): string => tables.join(',');

/** The question kind for a fact right now; division only when it was planned for this round. */
export function kindOf(question: QueuedQuestion, levels: Levels): Kind {
  const level = levelOf(levels, question.k);
  if (level === LEVEL.picture) return 'picture';
  if (level === LEVEL.choose) return 'choose';
  return question.d && level >= LEVEL.divide ? 'divide' : 'type';
}

/** Orders the questions so the same fact never comes twice in a row, and `notFirst` never opens the round. */
function spread(questions: readonly QueuedQuestion[], rng: Rng, notFirst?: string): QueuedQuestion[] {
  const left = shuffle(questions, rng);
  const out: QueuedQuestion[] = [];
  while (left.length > 0) {
    const last = out.length ? out[out.length - 1].k : notFirst;
    const count = (k: string) => left.filter((q) => q.k === k).length;
    let best = -1;
    left.forEach((q, i) => {
      if (q.k !== last && (best < 0 || count(q.k) > count(left[best].k))) best = i;
    });
    out.push(...left.splice(Math.max(best, 0), 1));
  }
  return out;
}

/**
 * A new round: up to 7 questions about known facts, and the rest about the first 3 facts not known
 * yet. At the start nothing is known, so the same 3 facts come back again and again.
 */
export function newRound(
  tables: readonly number[],
  levels: Levels,
  rng: Rng,
  notFirst?: string,
): MultiplicationProgress {
  const facts = factsOf(tables);
  const learning = facts.filter((f) => !isKnown(levels, f.key)).slice(0, MAX_LEARNING);
  const known = shuffle(
    facts.filter((f) => isKnown(levels, f.key)),
    rng,
  );
  const firstDivision = known.filter((f) => levelOf(levels, f.key) === LEVEL.divide);
  const review = known.filter((f) => levelOf(levels, f.key) > LEVEL.divide);
  const knownCount = learning.length === 0 ? ROUND_LENGTH : MAX_KNOWN;
  const picked = [
    ...firstDivision.slice(0, MAX_FIRST_DIVISION),
    ...review,
    ...firstDivision.slice(MAX_FIRST_DIVISION),
  ].slice(0, knownCount);

  const questions: QueuedQuestion[] = picked.map((f) =>
    levelOf(levels, f.key) === LEVEL.divide || rng() < 0.5 ? { k: f.key, d: true } : { k: f.key },
  );
  for (let i = 0; questions.length < ROUND_LENGTH; i++) questions.push({ k: learning[i % learning.length].key });

  return {
    fp: fingerprint(tables),
    queue: spread(questions, rng, notFirst),
    index: 0,
    roundPoints: 0,
    done: false,
    levels,
  };
}

/** The fact being asked, or the last one asked once the round is done. */
export const lastAsked = (p: MultiplicationProgress): string => p.queue[Math.min(p.index, p.queue.length - 1)].k;

/** Without a mistake the fact climbs; with one it goes back a step (from division: back to the multiplication). */
function nextLevel(level: number, kind: Kind, mistakes: number): number {
  if (mistakes === 0) {
    if (kind === 'divide') return LEVEL.review;
    return kind === 'type' ? Math.max(level, LEVEL.divide) : level + 1;
  }
  if (kind === 'divide' || level > LEVEL.type) return LEVEL.type;
  return Math.max(level - 1, LEVEL.picture);
}

/** Puts a missed fact back 2–3 questions later, instead of the round's last question; the round keeps its length. */
function askAgain(queue: readonly QueuedQuestion[], index: number): QueuedQuestion[] {
  const { k } = queue[index];
  const at = Math.min(index + RETURN_AFTER, queue.length - 1);
  // Too close to the end (the next round starts with it), or it's coming back anyway.
  if (at < index + 2 || queue.slice(index + 1, at + 1).some((q) => q.k === k)) return [...queue];
  return [...queue.slice(0, at), { k }, ...queue.slice(at)].slice(0, queue.length);
}

/** The current question was answered, after `mistakes` mistakes. */
export function completeQuestion(p: MultiplicationProgress, mistakes: number, points: number): MultiplicationProgress {
  const question = p.queue[p.index];
  const level = nextLevel(levelOf(p.levels, question.k), kindOf(question, p.levels), mistakes);
  const index = p.index + 1;
  return {
    ...p,
    queue: mistakes > 0 ? askAgain(p.queue, p.index) : p.queue,
    index,
    roundPoints: p.roundPoints + points,
    done: index >= p.queue.length,
    levels: { ...p.levels, [question.k]: level },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const isWhole = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

/** What the child already knows, from saved progress of any round; unusable entries are dropped. */
export function savedLevels(saved: unknown): Levels {
  if (!isRecord(saved) || !isRecord(saved.levels)) return {};
  return Object.fromEntries(
    Object.entries(saved.levels).filter((e): e is [string, number] => /^\d+x\d+$/.test(e[0]) && isWhole(e[1], LEVEL.review)),
  );
}

/** The saved round if it can be continued with these tables, else null. */
export function savedRound(saved: unknown, tables: readonly number[]): MultiplicationProgress | null {
  if (!isRecord(saved) || saved.fp !== fingerprint(tables) || saved.done !== false) return null;
  const { queue, index, roundPoints } = saved;
  if (!Array.isArray(queue) || queue.length !== ROUND_LENGTH) return null;
  const keys = new Set(factsOf(tables).map((f) => f.key));
  if (!queue.every((q) => isRecord(q) && typeof q.k === 'string' && keys.has(q.k))) return null;
  if (!isWhole(index, ROUND_LENGTH - 1) || typeof roundPoints !== 'number') return null;
  return {
    fp: saved.fp as string,
    queue: queue.map((q: { k: string; d?: unknown }) => (q.d === true ? { k: q.k, d: true } : { k: q.k })),
    index,
    roundPoints,
    done: false,
    levels: savedLevels(saved),
  };
}

/** How many facts of these tables are known. */
export const knownCount = (facts: readonly Fact[], levels: Levels): number =>
  facts.filter((f) => isKnown(levels, f.key)).length;
