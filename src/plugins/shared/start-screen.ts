/**
 * The screen before a round, shared by every game: a big Start button, and —
 * when a round is in progress — "ממשיכים" plus a smaller "מתחילים מהתחלה".
 * Restarting lives only here, never on the game screen (see CLAUDE.md).
 */
import { h, icon } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { wordCountLabel } from './letter-game/text';
import { LANGUAGES, type ForeignLang, type VoiceLang } from '../../core/scripts';
import type { Speaker } from '../../platform/tts';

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

/**
 * Checks the device voices for a list's foreign languages. `note()` is "אין קול בערבית במכשיר הזה"
 * for those it surely can't speak, or null; `onMissing` runs when one turns out missing (the voice
 * list can arrive seconds later), unless `alive()` is false by then.
 */
export function voiceCheck(langs: readonly VoiceLang[], speaker: Speaker, alive: () => boolean, onMissing: () => void) {
  const foreign = [...new Set(langs)].filter((l): l is ForeignLang => l !== 'he');
  const silent = new Set<ForeignLang>();
  for (const lang of foreign) {
    void speaker.canSpeak(lang).then((ok) => {
      if (ok || !alive()) return;
      silent.add(lang);
      onMissing();
    });
  }
  return {
    note(): HTMLElement | null {
      if (silent.size === 0) return null;
      const names = foreign.filter((l) => silent.has(l)).map((l) => LANGUAGES[l].name);
      return h('p', { class: 'muted voice-missing' }, `אין קול ב${names.join(' וב')} במכשיר הזה`);
    },
  };
}

/** Puts the current voice note on a start screen already shown, replacing an old one; nothing else moves (focus stays). */
export function showVoiceNote(root: HTMLElement, note: HTMLElement | null): void {
  const stage = root.querySelector('.stage.center');
  stage?.querySelector('.voice-missing')?.remove();
  if (note) stage?.appendChild(note);
}
