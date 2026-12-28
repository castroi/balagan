import { describe, expect, it } from 'vitest';
import { seededRng } from '../../src/core/rng';
import { easyGroups, factsOf, hintFor, optionsFor } from '../../src/plugins/multiplication/facts';
import { multiplication } from '../../src/plugins/multiplication';
import {
  completeQuestion,
  kindOf,
  LEVEL,
  newRound,
  ROUND_LENGTH,
  savedLevels,
  savedRound,
  type Levels,
  type MultiplicationProgress,
} from '../../src/plugins/multiplication/round';
import { getPlugin } from '../../src/plugins/registry';

const parse = (text: string) => multiplication.parse(text);

describe('editor', () => {
  it('reads tables in learning order, with commas, spaces or lines', () => {
    expect(parse('2, 10, 5').data).toEqual({ tables: [2, 10, 5] });
    expect(parse('2 10\n5;3').data).toEqual({ tables: [2, 10, 5, 3] });
  });

  it('drops a repeated number with a warning', () => {
    const r = parse('2, 5, 2');
    expect(r.data).toEqual({ tables: [2, 5] });
    expect(r.warnings).toHaveLength(1);
  });

  it.each(['0', '11', '2-5', '6*8', 'שתיים', '2.5', '100', ',,'])('rejects %s', (text) => {
    const r = parse(text);
    expect(r.data).toBeNull();
    expect(r.errors).toHaveLength(1);
  });

  it('writes back what it reads', () => {
    expect(multiplication.toText({ tables: [2, 10] })).toBe('2, 10');
  });
});

describe('deserialize', () => {
  it('accepts valid data and is registered', () => {
    expect(multiplication.deserialize({ tables: [10, 1] }, 1)).toEqual({ tables: [10, 1] });
    expect(getPlugin('multiplication')).toBe(multiplication);
  });

  it.each([null, 'x', {}, { tables: [] }, { tables: [0] }, { tables: [11] }, { tables: ['2'] }, { tables: [2, 2] }, { tables: [2.5] }])(
    'rejects %j',
    (raw) => expect(multiplication.deserialize(raw, 1)).toBeNull(),
  );

  it('rejects an unknown version', () => {
    expect(multiplication.deserialize({ tables: [2] }, 2)).toBeNull();
  });
});

describe('facts', () => {
  it('starts with adding, and counts 6×8 and 8×6 once', () => {
    expect(factsOf([4]).slice(0, 3).map((f) => [f.a, f.b])).toEqual([[1, 4], [2, 4], [3, 4]]);
    expect(factsOf([2, 10])).toHaveLength(19);
    expect(factsOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toHaveLength(55);
  });

  it('hints are correct', () => {
    expect(hintFor(3, 4)).toBe('4 + 4 + 4');
    expect(hintFor(6, 8)).toBe('5 × 8 + 8');
    expect(hintFor(7, 8)).toBe('5 × 8 + 2 × 8');
    expect(hintFor(9, 8)).toBe('10 × 8 − 8');
    for (let a = 1; a <= 10; a++) {
      for (let b = 1; b <= 10; b++) {
        const value = hintFor(a, b)
          .replaceAll(' ', '')
          .replaceAll('−', '+-')
          .split('+')
          .reduce((sum, part) => sum + part.split('×').reduce((x, n) => x * Number(n), 1), 0);
        expect(value, `${a}×${b}`).toBe(a * b);
        expect(easyGroups(a)).toBeLessThanOrEqual(a);
      }
    }
  });

  it('always offers 4 different answers from 1 to 100, one of them right', () => {
    const rng = seededRng(1);
    const places = new Set<number>();
    for (let a = 1; a <= 10; a++) {
      for (let b = 1; b <= 10; b++) {
        const options = optionsFor(a, b, rng);
        expect(new Set(options).size, `${a}×${b}`).toBe(4);
        expect(options).toContain(a * b);
        expect(options.every((n) => Number.isInteger(n) && n >= 1 && n <= 100)).toBe(true);
        places.add(options.indexOf(a * b));
      }
    }
    expect(places.size).toBe(4);
  });

  it('wrong answers for 6×8 are close mistakes', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const n of optionsFor(6, 8, seededRng(seed))) expect([48, 42, 54, 40, 56, 14]).toContain(n);
    }
  });
});

const noRepeats = (p: MultiplicationProgress) => p.queue.every((q, i) => i === 0 || q.k !== p.queue[i - 1].k);
const allAt = (tables: number[], level: number): Levels => Object.fromEntries(factsOf(tables).map((f) => [f.key, level]));

describe('round', () => {
  it('a beginner gets only the first 3 facts, never the same one twice in a row', () => {
    for (let seed = 0; seed < 50; seed++) {
      const p = newRound([2], {}, seededRng(seed), '1x2');
      expect(p.queue).toHaveLength(ROUND_LENGTH);
      expect([...new Set(p.queue.map((q) => q.k))].sort()).toEqual(['1x2', '2x2', '2x3']);
      expect(noRepeats(p)).toBe(true);
      expect(p.queue[0].k).not.toBe('1x2');
      expect(p.queue.some((q) => q.d)).toBe(false);
    }
  });

  it('later: 7 known and 3 new facts; all known: only review', () => {
    const levels = Object.fromEntries(factsOf([2, 5]).slice(0, 12).map((f) => [f.key, LEVEL.review]));
    const p = newRound([2, 5], levels, seededRng(3));
    expect(p.queue.filter((q) => levels[q.k] !== undefined)).toHaveLength(7);
    expect(new Set(p.queue.map((q) => q.k)).size).toBe(10);
    expect(newRound([2], allAt([2], LEVEL.review), seededRng(3)).queue).toHaveLength(ROUND_LENGTH);
  });

  it('a fact climbs: picture, choose, type, division, review', () => {
    let p: MultiplicationProgress = { ...newRound([2], {}, seededRng(1)), queue: [{ k: '2x3' }, { k: '2x3' }, { k: '2x3' }, { k: '2x3' }] };
    const kinds = [];
    for (let i = 0; i < 4; i++) {
      kinds.push(kindOf(p.queue[p.index], p.levels));
      p = completeQuestion(p, 0, 10);
    }
    // Division waits for a later round, even when the fact becomes known in this one.
    expect(kinds).toEqual(['picture', 'choose', 'type', 'type']);
    expect(p).toMatchObject({ done: true, roundPoints: 40, levels: { '2x3': LEVEL.divide } });
    const next = newRound([2], p.levels, seededRng(1));
    const q = next.queue.find((x) => x.k === '2x3')!;
    expect(kindOf(q, next.levels)).toBe('divide');
    const after = completeQuestion({ ...next, queue: [q], index: 0 }, 0, 10);
    expect(after.levels['2x3']).toBe(LEVEL.review);
  });

  it('a mistake goes back a step', () => {
    const after = (level: number, d = false) => {
      const p = { ...newRound([2], { '2x3': level }, seededRng(1)), queue: [d ? { k: '2x3', d } : { k: '2x3' }] };
      return completeQuestion(p, 1, 7).levels['2x3'];
    };
    expect(after(LEVEL.picture)).toBe(LEVEL.picture);
    expect(after(LEVEL.choose)).toBe(LEVEL.picture);
    expect(after(LEVEL.type)).toBe(LEVEL.choose);
    expect(after(LEVEL.divide, true)).toBe(LEVEL.type);
    expect(after(LEVEL.review)).toBe(LEVEL.type);
  });

  it('a missed fact comes back 3 questions later, and the round keeps its length', () => {
    const queue = ['1x2', '2x2', '2x3', '2x4', '2x5', '2x6', '2x7', '2x8', '2x9', '2x10'].map((k) => ({ k }));
    const p = { ...newRound([2], {}, seededRng(1)), queue };
    expect(completeQuestion(p, 1, 7).queue.map((q) => q.k)).toEqual([
      '1x2', '2x2', '2x3', '1x2', '2x4', '2x5', '2x6', '2x7', '2x8', '2x9',
    ]);
    // 2 later just before the end; not at all when there's no room.
    expect(completeQuestion({ ...p, index: 7 }, 1, 7).queue.at(-1)).toEqual({ k: '2x8' });
    expect(completeQuestion({ ...p, index: 8 }, 1, 7).queue).toEqual(queue);
  });

  it('mistakes never put the same fact twice in a row', () => {
    for (let seed = 0; seed < 100; seed++) {
      const rng = seededRng(seed);
      let p = newRound([2, 5], {}, rng);
      while (!p.done) p = completeQuestion(p, rng() < 0.5 ? 1 : 0, 7);
      expect(noRepeats(p)).toBe(true);
      expect(p.queue).toHaveLength(ROUND_LENGTH);
    }
  });

  it('a child who makes no mistakes gets to know every fact, division included', () => {
    const rng = seededRng(5);
    let levels: Levels = {};
    let rounds = 0;
    while (factsOf([2, 10, 5]).some((f) => levels[f.key] !== LEVEL.review)) {
      let p = newRound([2, 10, 5], levels, rng);
      while (!p.done) p = completeQuestion(p, 0, 10);
      levels = p.levels;
      expect(++rounds).toBeLessThan(80);
    }
  });
});

describe('saved progress', () => {
  it('continues a round, and starts a new one for other tables with what is known kept', () => {
    const p = completeQuestion(newRound([2], {}, seededRng(1)), 0, 10);
    const saved: unknown = JSON.parse(JSON.stringify(p));
    expect(savedRound(saved, [2])).toEqual(p);
    expect(savedRound(saved, [2, 5])).toBeNull();
    expect(savedLevels(saved)).toEqual(p.levels);
  });

  it('refuses broken data', () => {
    const p = newRound([2], {}, seededRng(1));
    for (const bad of [null, 5, { ...p, index: 10 }, { ...p, queue: [] }, { ...p, done: true }, { ...p, queue: p.queue.map(() => ({ k: '7x7' })) }, { ...p, roundPoints: 'x' }]) {
      expect(savedRound(bad, [2])).toBeNull();
    }
    expect(savedLevels({ levels: { '2x3': 9, x: 1, '2x4': 2 } })).toEqual({ '2x4': 2 });
    expect(savedLevels(undefined)).toEqual({});
  });

  it('the home card counts what is known', () => {
    expect(multiplication.summary({ tables: [2] }, undefined)).toEqual({ line: 'יודעים 0 מתוך 10 תרגילים', fraction: 0 });
    expect(multiplication.summary({ tables: [2] }, { levels: { '2x3': 3, '2x4': 2 } }).fraction).toBe(0.1);
  });
});
