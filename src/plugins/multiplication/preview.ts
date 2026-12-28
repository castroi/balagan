import { h } from '../../ui/dom';
import { factsOf } from './facts';
import type { MultiplicationData } from './parse';

/** "מה הילד ילמד": the exercises of each table, in the order they are introduced. */
export function previewTables(data: MultiplicationData): HTMLElement {
  const facts = factsOf(data.tables);
  return h(
    'div',
    { class: 'preview' },
    h('span', { class: 'preview-title' }, `מה הילד ילמד (${facts.length} תרגילי כפל לפי הסדר, ואחרי כל אחד גם החילוק):`),
    ...data.tables.flatMap((t) => {
      const own = facts.filter((f) => f.b === t);
      // Every exercise of this table was already in the earlier ones.
      if (own.length === 0) return [];
      return [
        h(
          'div',
          { class: 'preview-question' },
          h('span', { class: 'preview-q' }, `כפולות של ${t}`),
          h('span', { class: 'preview-facts', dir: 'ltr' }, own.map((f) => `${f.a}×${f.b}`).join('   ')),
        ),
      ];
    }),
  );
}
