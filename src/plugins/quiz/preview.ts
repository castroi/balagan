import { h, icon } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import type { QuizData } from './parse';

/** "מה הילד יראה": each question, its correct answer (green, ✓) and the wrong ones (dashed), and the count. */
export function previewQuiz(data: QuizData): HTMLElement {
  return h(
    'div',
    { class: 'preview' },
    h('span', { class: 'preview-title' }, `מה הילד יראה (${data.items.length} שאלות, בסדר אקראי; גם התשובות מתערבבות):`),
    ...data.items.map((item, n) =>
      h(
        'div',
        { class: 'preview-question' },
        h('span', { class: 'preview-q' }, `${n + 1}. ${item.q}`),
        h(
          'span',
          { class: 'preview-tiles' },
          ...item.a.map((a, i) =>
            i === item.c
              ? h('span', { class: 'mini-word right', title: 'התשובה הנכונה' }, a, icon(ICONS.check, 'icon mini-check'))
              : h('span', { class: 'mini-word extra', title: 'תשובה שגויה' }, a),
          ),
        ),
      ),
    ),
  );
}
