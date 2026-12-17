/**
 * The "חידון" game screen: read (or hear) a question, tap the one correct
 * answer among 2–4. The answer logic is Choose Word's (`choose-word/round.ts`).
 */
import { h, icon, delay, prefersReducedMotion } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { announce } from '../../ui/dialog';
import { defaultRng } from '../../core/rng';
import { pointsForMistakes } from '../../core/scoring';
import type { GameContext } from '../types';
import { startScreen, type ItemLabels } from '../shared/start-screen';
import { CELEBRATION_MS, MAX_DOTS } from '../shared/letter-game/view';
import { completeWord, isValidProgress, lastPlayed, newProgress, type RoundProgress } from '../shared/letter-game/progress';
import { questionCountLabel } from '../shared/letter-game/text';
import { choose, createChoiceRound, type ChoiceRound } from '../choose-word/round';
import { LABELS, type QuizItem } from './parse';

type Phase = 'intro' | 'play' | 'celebrate' | 'end';

export const QUESTION_LABELS: ItemLabels = {
  count: questionCountLabel,
  position: (index, total) => `שאלה ${index} מתוך ${total}`,
};

/** What the speaker button says: the question, then each answer after its letter, in the order shown. */
export const spokenQuestion = (q: string, options: readonly string[]): string =>
  [q, ...options.map((o, i) => `${LABELS[i]}: ${o}`)].map((t) => (/[.?!:]$/.test(t) ? t : `${t}.`)).join(' ');

/** `keys` identify the content for saved progress (one per question); progress resets when they change. */
export function mountQuizGame(
  container: HTMLElement,
  items: readonly QuizItem[],
  keys: readonly string[],
  ctx: GameContext,
): () => void {
  let destroyed = false;
  let busy = false;
  let message = '';
  let lastPoints = 0;
  let skipCelebration: (() => void) | null = null;
  let repeatTimer: number | null = null;
  const cancelRepeat = () => {
    if (repeatTimer !== null) window.clearTimeout(repeatTimer);
    repeatTimer = null;
  };

  const saved = ctx.loadProgress();
  let progress: RoundProgress =
    isValidProgress(saved, keys) && !saved.done ? saved : newProgress(keys, defaultRng);
  if (progress !== saved) ctx.commit(progress);

  const current = (p: RoundProgress): QuizItem => items[p.order[p.index]];
  const roundFor = (p: RoundProgress): ChoiceRound => {
    const item = current(p);
    return createChoiceRound(item.a[item.c], item.a.filter((_, i) => i !== item.c), defaultRng);
  };
  let round: ChoiceRound = roundFor(progress);
  let phase: Phase = 'intro';

  const root = h('div', { class: 'screen game quiz' });
  container.appendChild(root);

  // ---------- actions ----------

  /** A new question: only the question is read; the speaker button reads the answers too. */
  const speakQuestion = () => void ctx.speaker.speak(current(progress).q);
  const speakAll = () => void ctx.speaker.speak(spokenQuestion(current(progress).q, round.options));

  /** Keyboard and screen-reader users land on the speaker when a round starts. */
  const focusSpeaker = () => root.querySelector<HTMLElement>('.speaker-btn')?.focus({ preventScroll: true });

  function start() {
    ctx.sounds.unlock();
    phase = 'play';
    render();
    focusSpeaker();
    speakQuestion();
  }

  async function onChoose(option: string) {
    if (busy || phase !== 'play') return;
    const { round: next, result } = choose(round, option);
    if (result === 'ignored') return;
    round = next;

    if (result === 'wrong') {
      busy = true;
      message = 'כמעט! נסו שוב';
      announce(message);
      ctx.sounds.play('wrong');
      render(option);
      await delay(prefersReducedMotion() ? 300 : 550);
      if (destroyed) return;
      busy = false;
      render();
      return;
    }

    message = '';
    ctx.sounds.play('correct');
    await celebrate();
  }

  async function celebrate() {
    busy = true;
    lastPoints = pointsForMistakes(round.mistakes);
    progress = completeWord(progress, lastPoints);
    ctx.commit(progress, lastPoints);
    phase = 'celebrate';
    announce(`כל הכבוד! ${lastPoints} נקודות. התשובה: ${round.word}`);
    render();
    ctx.sounds.play('success');

    // Say the right answer after a short pause — unless the kid skips ahead or
    // leaves first, so an old answer never plays over the next question.
    const answer = round.word;
    const repeated = new Promise<void>((resolve) => {
      repeatTimer = window.setTimeout(() => {
        repeatTimer = null;
        if (destroyed || phase !== 'celebrate') return resolve();
        void ctx.speaker.speak(answer).then(resolve);
      }, 500);
    });
    const skipped = new Promise<void>((resolve) => (skipCelebration = resolve));
    // The right answer next to the tried ones stays the time set on the edit screen; otherwise 1.6 s.
    const showsPair = round.tried.length > 0;
    await Promise.race([skipped, Promise.all([delay(showsPair ? ctx.pairMs : CELEBRATION_MS), repeated])]);
    cancelRepeat();
    skipCelebration = null;
    if (destroyed) return;

    if (progress.done) {
      phase = 'end';
    } else {
      round = roundFor(progress);
      phase = 'play';
      speakQuestion();
    }
    busy = false;
    render();
  }

  /** A new round (new order, round points 0; the total is kept): "לשחק שוב" at the end, or restart on the start screen. */
  function playAgain() {
    ctx.sounds.unlock();
    progress = newProgress(keys, defaultRng, lastPlayed(progress));
    ctx.commit(progress);
    round = roundFor(progress);
    phase = 'play';
    message = '';
    render();
    focusSpeaker();
    speakQuestion();
  }

  function restart() {
    announce('מתחילים מהתחלה');
    playAgain();
  }

  // ---------- rendering ----------

  function progressIndicator() {
    // While celebrating, the finished question is still the one shown ("1 / 20", not "2 / 20").
    const shown = phase === 'celebrate' ? progress.index : Math.min(progress.index + 1, items.length);
    const label = QUESTION_LABELS.position(shown, items.length);
    if (items.length > MAX_DOTS) {
      return h('div', { class: 'counter', role: 'img', 'aria-label': label, dir: 'ltr' }, `${shown} / ${items.length}`);
    }
    const dots = h('div', { class: 'dots', role: 'img', 'aria-label': label });
    progress.order.forEach((_, i) => {
      const cls = i < progress.index ? 'dot done' : i === progress.index && phase !== 'end' ? 'dot current' : 'dot';
      dots.appendChild(h('span', { class: cls }));
    });
    return dots;
  }

  function topBar() {
    return h(
      'header',
      { class: 'topbar' },
      h(
        'button',
        { class: 'icon-btn', type: 'button', 'aria-label': 'חזרה לבית', onclick: () => ctx.exit() },
        icon(ICONS.home),
      ),
      progressIndicator(),
      h('div', { class: 'points-chip' }, icon(ICONS.star, 'icon star'), h('span', {}, String(ctx.totalPoints()))),
    );
  }

  /** The question being played (while celebrating, the one just answered: the round still holds its answers). */
  function questionCard(q: string) {
    return h(
      'div',
      { class: 'quiz-question' },
      h(
        'button',
        {
          class: 'speaker-btn',
          type: 'button',
          'aria-label': 'לשמוע את השאלה והתשובות',
          onclick: speakAll,
          ...(phase === 'celebrate' ? { disabled: true } : {}),
        },
        icon(ICONS.speaker, 'icon speaker-icon'),
      ),
      h('p', { class: 'quiz-question-text' }, q),
    );
  }

  function answersEl(wrong?: string) {
    const grid = h('div', { class: 'choices one quiz-answers' });
    round.options.forEach((option, i) => {
      const right = round.solved && option === round.word;
      const dimmed = round.tried.includes(option) && wrong !== option;
      const state = right ? ', נכון' : dimmed ? ', נוסתה' : '';
      grid.appendChild(
        h(
          'button',
          {
            class: `choice${right ? ' right' : ''}${wrong === option ? ' wrong' : ''}${dimmed ? ' dimmed' : ''}`,
            type: 'button',
            'aria-label': `תשובה ${LABELS[i]}: ${option}${state}`,
            'data-option': i,
            ...(dimmed ? { 'aria-disabled': 'true' } : {}),
            onclick: () => void onChoose(option),
          },
          h('span', { class: 'answer-label', 'aria-hidden': 'true' }, LABELS[i]),
          h('span', { class: 'choice-text' }, option),
          right ? h('span', { class: 'check-badge' }, icon(ICONS.check)) : null,
        ),
      );
    });
    return grid;
  }

  function celebration() {
    return h(
      'button',
      { class: 'quiz-celebration', type: 'button', 'aria-label': 'לשאלה הבאה', onclick: () => skipCelebration?.() },
      icon(ICONS.star, 'icon star'),
      h('span', { class: 'celebrate-points', dir: 'ltr' }, `+${lastPoints}`),
      h('span', { class: 'celebrate-text' }, 'כל הכבוד!'),
    );
  }

  function introView() {
    return startScreen({
      index: progress.index,
      total: items.length,
      onStart: start,
      onRestart: restart,
      labels: QUESTION_LABELS,
    });
  }

  function endView() {
    return h(
      'div',
      { class: 'stage center end' },
      icon(ICONS.star, 'icon end-star'),
      h('h1', { class: 'title', tabindex: -1 }, 'כל הכבוד!'),
      h('p', { class: 'muted big' }, items.length === 1 ? 'ענית על השאלה' : `ענית על כל ${items.length} השאלות`),
      h(
        'div',
        { class: 'points-chip large' },
        icon(ICONS.star, 'icon star'),
        h('span', {}, `${progress.roundPoints} נקודות`),
      ),
      h(
        'div',
        { class: 'end-actions' },
        h(
          'button',
          { class: 'btn btn-primary btn-big', type: 'button', onclick: playAgain },
          icon(ICONS.again),
          h('span', {}, 'לשחק שוב'),
        ),
        h(
          'button',
          { class: 'btn btn-big', type: 'button', onclick: () => ctx.exit() },
          icon(ICONS.home),
          h('span', {}, 'חזרה לבית'),
        ),
      ),
    );
  }

  function render(wrong?: string) {
    if (destroyed) return;
    // Re-rendering replaces the buttons; keep keyboard focus in the game (same answer when it's still there).
    const hadFocus = root.contains(document.activeElement);
    const focused = hadFocus ? (document.activeElement as HTMLElement).dataset.option : undefined;
    root.replaceChildren(topBar());
    if (phase === 'intro') {
      root.appendChild(introView());
      return;
    }
    if (phase === 'end') {
      root.appendChild(endView());
      // A new screen inside the game: focus its title.
      root.querySelector<HTMLElement>('.end .title')?.focus({ preventScroll: true });
      return;
    }
    // While celebrating, progress has moved on: the question shown is the one the round belongs to.
    const q = phase === 'celebrate' ? items[progress.order[progress.index - 1]].q : current(progress).q;
    root.appendChild(
      h(
        'div',
        { class: 'stage quiz-stage' },
        questionCard(q),
        phase === 'celebrate' ? celebration() : h('p', { class: 'message' }, message),
      ),
    );
    const grid = answersEl(wrong);
    root.appendChild(grid);
    if (phase === 'celebrate') {
      if (hadFocus) root.querySelector<HTMLElement>('.quiz-celebration')?.focus();
      return;
    }
    if (hadFocus) {
      const same = focused === undefined ? null : grid.querySelector<HTMLElement>(`.choice[data-option="${focused}"]`);
      if (same) same.focus();
      else focusSpeaker();
    }
  }

  render();

  return () => {
    destroyed = true;
    cancelRepeat();
    skipCelebration?.();
    ctx.speaker.cancel();
    root.remove();
  };
}
