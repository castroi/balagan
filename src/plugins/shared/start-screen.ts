/**
 * The screen before a round, shared by every game: a big Start button, and —
 * when a round is in progress — "ממשיכים" plus a smaller "מתחילים מהתחלה".
 * Restarting lives only here, never on the game screen (see CLAUDE.md).
 */
import { h, icon } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { wordCountLabel } from './letter-game/text';

export interface StartScreenOptions {
  /** Index of the next item in the saved round; above 0 means a round is in progress. */
  index: number;
  total: number;
  onStart: () => void;
  onRestart: () => void;
  /** How the items are counted: words by default ("מילה 3 מתוך 20", "20 מילים"). */
  labels?: ItemLabels;
}

export interface ItemLabels {
  count(n: number): string;
  position(index: number, total: number): string;
}

export const WORD_LABELS: ItemLabels = {
  count: wordCountLabel,
  position: (index, total) => `מילה ${index} מתוך ${total}`,
};

/** True when the saved round can be continued — and so also restarted. */
export const isResuming = (index: number): boolean => index > 0;

export function startScreen({ index, total, onStart, onRestart, labels = WORD_LABELS }: StartScreenOptions): HTMLElement {
  const resuming = isResuming(index);
  return h(
    'div',
    { class: 'stage center' },
    h(
      'button',
      { class: 'start-btn', type: 'button', onclick: onStart },
      icon(ICONS.play, 'icon start-icon'),
      h('span', {}, resuming ? 'ממשיכים' : 'התחלה'),
    ),
    h('p', { class: 'muted big' }, resuming ? labels.position(index + 1, total) : labels.count(total)),
    resuming
      ? h(
          'button',
          { class: 'btn restart-btn', type: 'button', onclick: onRestart },
          icon(ICONS.again),
          h('span', {}, 'מתחילים מהתחלה'),
        )
      : null,
  );
}
