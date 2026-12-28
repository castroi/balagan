/**
 * The "כפל וחילוק" game screen: choose the answer among 4 (new facts, with a picture),
 * then type it on a number pad, then the matching division as a triangle with a missing number.
 */
import { h, icon, delay, prefersReducedMotion } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { announce } from '../../ui/dialog';
import { defaultRng } from '../../core/rng';
import { pointsForMistakes } from '../../core/scoring';
import type { GameContext } from '../types';
import { startScreen } from '../shared/start-screen';
import { CELEBRATION_MS } from '../shared/letter-game/view';
import { QUESTION_LABELS } from '../quiz/view';
import { easyGroups, factsOf, hintFor, optionsFor } from './facts';
import {
  completeQuestion,
  kindOf,
  lastAsked,
  newRound,
  savedLevels,
  savedRound,
  type Kind,
  type MultiplicationProgress,
} from './round';

type Phase = 'intro' | 'play' | 'celebrate' | 'end';

/** The question on the screen. */
interface Question {
  kind: Kind;
  /** a × b, or (a × b) : a in division. */
  a: number;
  b: number;
  answer: number;
  /** Choices only: in the order shown, never reshuffled. */
  options: number[];
  tried: number[];
  mistakes: number;
}

/** Longest answer: 100. */
const MAX_DIGITS = 3;

const TIMES: Record<number, string> = { 1: 'פעם אחת', 2: 'פעמיים' };

/** What the voice says: a new fact as groups ("3 פעמים 4"), later "3 כפול 4", and "12 חלקי 3". */
const spokenQuestion = ({ kind, a, b }: Question): string => {
  if (kind === 'divide') return `${a * b} חלקי ${a}`;
  return kind === 'picture' ? `${TIMES[a] ?? `${a} פעמים`} ${b}` : `${a} כפול ${b}`;
};

const spokenResult = ({ kind, a, b }: Question): string =>
  kind === 'divide' ? `${a * b} חלקי ${a} שווה ${b}` : `${a} כפול ${b} שווה ${a * b}`;

const groupsLabel = (a: number, b: number): string => (a === 1 ? `קבוצה אחת של ${b}` : `${a} קבוצות של ${b}`);

export function mountMultiplicationGame(
  container: HTMLElement,
  tables: readonly number[],
  ctx: GameContext,
): () => void {
  let destroyed = false;
  let busy = false;
  let message = '';
  let typed = '';
  let lastPoints = 0;
  let skipCelebration: (() => void) | null = null;
  let repeatTimer: number | null = null;
  const cancelRepeat = () => {
    if (repeatTimer !== null) window.clearTimeout(repeatTimer);
    repeatTimer = null;
  };

  const facts = new Map(factsOf(tables).map((f) => [f.key, f]));
  const saved = ctx.loadProgress();
  const resumed = savedRound(saved, tables);
  let progress: MultiplicationProgress = resumed ?? newRound(tables, savedLevels(saved), defaultRng);
  if (!resumed) ctx.commit(progress);

  function questionFor(p: MultiplicationProgress): Question {
    const queued = p.queue[p.index];
    const kind = kindOf(queued, p.levels);
    let { a, b } = facts.get(queued.k)!;
    const choosing = kind === 'picture' || kind === 'choose';
    // Once it's typed, 6 × 8 is also asked as 8 × 6 (and 48 : 6 as 48 : 8).
    if (!choosing && defaultRng() < 0.5) [a, b] = [b, a];
    return {
      kind,
      a,
      b,
      answer: kind === 'divide' ? b : a * b,
      options: choosing ? optionsFor(a, b, defaultRng) : [],
      tried: [],
      mistakes: 0,
    };
  }
  let question: Question = questionFor(progress);
  let phase: Phase = 'intro';

  const isChoosing = () => question.kind === 'picture' || question.kind === 'choose';

  const root = h('div', { class: 'screen game quiz mul' });
  container.appendChild(root);

  // ---------- actions ----------

  const speakQuestion = () => void ctx.speaker.speak(spokenQuestion(question));

  /** Keyboard and screen-reader users land on the speaker when a round starts. */
  const focusSpeaker = () => root.querySelector<HTMLElement>('.speaker-btn')?.focus({ preventScroll: true });

  function start() {
    ctx.sounds.unlock();
    phase = 'play';
    render();
    focusSpeaker();
    speakQuestion();
  }

  async function onChoose(option: number) {
    if (busy || phase !== 'play' || question.tried.includes(option)) return;
    if (option === question.answer) return celebrate();
    question = { ...question, tried: [...question.tried, option], mistakes: question.mistakes + 1 };
    await showMistake('כמעט! נסו שוב', option);
  }

  function onKey(digit: string) {
    if (busy || phase !== 'play' || typed.length >= MAX_DIGITS) return;
    // No leading zero: no answer starts with one.
    if (typed === '' && digit === '0') return;
    typed += digit;
    updateTyped();
  }

  function onDelete() {
    if (busy || phase !== 'play') return;
    typed = typed.slice(0, -1);
    updateTyped();
  }

  async function onSubmit() {
    if (busy || phase !== 'play' || typed === '') return;
    if (Number(typed) === question.answer) return celebrate();
    // The answer is shown from here on, and the child types it; copying it wrong isn't another mistake.
    question = { ...question, mistakes: 1 };
    await showMistake(`כמעט! כתבו ${question.answer}`, Number(typed));
  }

  async function showMistake(text: string, wrong: number) {
    busy = true;
    message = text;
    announce(text);
    ctx.sounds.play('wrong');
    render(wrong);
    await delay(prefersReducedMotion() ? 300 : 550);
    if (destroyed) return;
    busy = false;
    typed = '';
    render();
  }

  async function celebrate() {
    busy = true;
    message = '';
    lastPoints = pointsForMistakes(question.mistakes);
    progress = completeQuestion(progress, question.mistakes, lastPoints);
    ctx.commit(progress, lastPoints);
    phase = 'celebrate';
    const result = spokenResult(question);
    announce(`כל הכבוד! ${lastPoints} נקודות. ${result}`);
    render();
    ctx.sounds.play('success');

    // Say the whole exercise after a short pause — unless the kid skips ahead or leaves first.
    const repeated = new Promise<void>((resolve) => {
      repeatTimer = window.setTimeout(() => {
        repeatTimer = null;
        if (destroyed || phase !== 'celebrate') return resolve();
        void ctx.speaker.speak(result).then(resolve);
      }, 500);
    });
    const skipped = new Promise<void>((resolve) => (skipCelebration = resolve));
    // After a mistake the answer stays the time set on the edit screen; otherwise 1.6 s.
    await Promise.race([skipped, Promise.all([delay(question.mistakes > 0 ? ctx.pairMs : CELEBRATION_MS), repeated])]);
    cancelRepeat();
    skipCelebration = null;
    if (destroyed) return;

    typed = '';
    if (progress.done) {
      phase = 'end';
    } else {
      question = questionFor(progress);
      phase = 'play';
      speakQuestion();
    }
    busy = false;
    render();
  }

  /** A new round (round points 0; the total and what the child knows are kept). */
  function playAgain() {
    ctx.sounds.unlock();
    progress = newRound(tables, progress.levels, defaultRng, lastAsked(progress));
    ctx.commit(progress);
    question = questionFor(progress);
    phase = 'play';
    message = '';
    typed = '';
    render();
    focusSpeaker();
    speakQuestion();
  }

  function restart() {
    announce('מתחילים מהתחלה');
    playAgain();
  }

  // ---------- rendering ----------

  function topBar() {
    // While celebrating, the finished question is still the one shown.
    const shown = phase === 'celebrate' ? progress.index : Math.min(progress.index + 1, progress.queue.length);
    const dots = h('div', { class: 'dots', role: 'img', 'aria-label': QUESTION_LABELS.position(shown, progress.queue.length) });
    progress.queue.forEach((_, i) => {
      const cls = i < progress.index ? 'dot done' : i === progress.index ? 'dot current' : 'dot';
      dots.appendChild(h('span', { class: cls }));
    });
    return h(
      'header',
      { class: 'topbar' },
      h(
        'button',
        { class: 'icon-btn', type: 'button', 'aria-label': 'חזרה לבית', onclick: () => ctx.exit() },
        icon(ICONS.home),
      ),
      dots,
      h('div', { class: 'points-chip' }, icon(ICONS.star, 'icon star'), h('span', {}, String(ctx.totalPoints()))),
    );
  }

  const equationLabel = () => `${spokenQuestion(question)} שווה ${typed || 'כמה?'}`;

  function questionRow(wrong?: number) {
    const { kind, a, b, answer } = question;
    const solved = phase === 'celebrate';
    const state = solved ? ' right' : !isChoosing() && wrong !== undefined ? ' wrong' : '';
    return h(
      'div',
      { class: 'quiz-question mul-question' },
      h(
        'button',
        {
          class: 'speaker-btn',
          type: 'button',
          'aria-label': 'לשמוע את התרגיל',
          onclick: speakQuestion,
          ...(solved ? { disabled: true } : {}),
        },
        icon(ICONS.speaker, 'icon speaker-icon'),
      ),
      h(
        'div',
        { class: 'mul-equation', dir: 'ltr', role: 'img', 'aria-label': solved ? spokenResult(question) : equationLabel() },
        h('span', {}, kind === 'divide' ? `${a * b} : ${a} =` : `${a} × ${b} =`),
        h('span', { class: `mul-answer${state}` }, solved ? String(answer) : typed || '?'),
      ),
    );
  }

  /** Rows of dots, one row per group; the groups added to the easy part look different, and 9 is 10 with one taken away. */
  function picture(a: number, b: number) {
    const rows = a === 9 ? 10 : a;
    const easy = a === 9 ? 9 : easyGroups(a);
    const extra = a === 9 ? ' away' : ' extra';
    return h(
      'div',
      { class: `mul-groups${rows > 5 ? ' small' : ''}`, role: 'img', 'aria-label': groupsLabel(a, b), dir: 'ltr' },
      ...Array.from({ length: rows }, (_, r) =>
        h(
          'div',
          { class: `mul-group${r >= easy ? extra : ''}` },
          ...Array.from({ length: b }, () => h('span', { class: 'mul-dot' })),
        ),
      ),
    );
  }

  /** The division triangle: the product on top, its two numbers below; the missing one is "?" until it's shown. */
  function triangle(shown: boolean) {
    const { a, b } = question;
    return h(
      'div',
      { class: 'mul-triangle', dir: 'ltr', 'aria-hidden': 'true' },
      h('span', { class: 'mul-corner top' }, String(a * b)),
      h('span', { class: 'mul-corner' }, String(a)),
      h('span', { class: `mul-corner missing${shown ? ' shown' : ''}` }, shown ? String(b) : '?'),
    );
  }

  /** The space under the exercise keeps its height, so the buttons don't move when the picture appears. */
  function helpArea() {
    const { kind, a, b, mistakes } = question;
    const area = h('div', { class: 'mul-help' });
    // Typing shows the answer after a mistake; choosing never does before it's found.
    const showAnswer = phase === 'celebrate' || (!isChoosing() && mistakes > 0);
    if (kind === 'divide') {
      area.appendChild(triangle(showAnswer));
      if (showAnswer) area.appendChild(h('p', { class: 'mul-hint', dir: 'ltr' }, `${a} × ${b} = ${a * b}`));
    } else if (kind === 'picture' || mistakes > 0) {
      area.append(
        picture(a, b),
        h('p', { class: 'mul-caption' }, groupsLabel(a, b)),
        h('p', { class: 'mul-hint', dir: 'ltr' }, showAnswer ? `${hintFor(a, b)} = ${a * b}` : hintFor(a, b)),
      );
    }
    return area;
  }

  function optionsEl(wrong?: number) {
    return h(
      'div',
      { class: 'choices mul-options', dir: 'ltr' },
      ...question.options.map((option) => {
        const right = phase === 'celebrate' && option === question.answer;
        const dimmed = question.tried.includes(option) && wrong !== option;
        const state = right ? ', נכון' : dimmed ? ', נוסתה' : '';
        return h(
          'button',
          {
            class: `choice${right ? ' right' : ''}${wrong === option ? ' wrong' : ''}${dimmed ? ' dimmed' : ''}`,
            type: 'button',
            'aria-label': `תשובה: ${option}${state}`,
            'data-focus': option,
            ...(dimmed ? { 'aria-disabled': 'true' } : {}),
            onclick: () => void onChoose(option),
          },
          h('span', { class: 'choice-text' }, String(option)),
          right ? h('span', { class: 'check-badge' }, icon(ICONS.check)) : null,
        );
      }),
    );
  }

  function keypad() {
    const key = (digit: string) =>
      h('button', { class: 'mul-key', type: 'button', 'data-focus': digit, onclick: () => onKey(digit) }, digit);
    return h(
      'div',
      { class: 'mul-keypad', dir: 'ltr' },
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(key),
      h(
        'button',
        { class: 'mul-key delete', type: 'button', 'aria-label': 'מחיקה', 'data-focus': 'delete', onclick: onDelete },
        icon(ICONS.backspace),
      ),
      key('0'),
      h(
        'button',
        {
          class: 'mul-key submit',
          type: 'button',
          'aria-label': 'בדיקה',
          'aria-disabled': String(typed === ''),
          'data-focus': 'submit',
          onclick: () => void onSubmit(),
        },
        icon(ICONS.check),
      ),
    );
  }

  /** Shows the typed digits without redrawing the pad, so fast taps aren't lost. */
  function updateTyped() {
    const box = root.querySelector('.mul-answer');
    if (box) box.textContent = typed || '?';
    root.querySelector('.mul-equation')?.setAttribute('aria-label', equationLabel());
    root.querySelector('.mul-key.submit')?.setAttribute('aria-disabled', String(typed === ''));
    if (typed) announce(typed);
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

  function endView() {
    return h(
      'div',
      { class: 'stage center end' },
      icon(ICONS.star, 'icon end-star'),
      h('h1', { class: 'title', tabindex: -1 }, 'כל הכבוד!'),
      h('p', { class: 'muted big' }, `ענית על כל ${progress.queue.length} השאלות`),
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

  function render(wrong?: number) {
    if (destroyed) return;
    // Re-rendering replaces the buttons; keep keyboard focus in the game (same button when it's still there).
    const hadFocus = root.contains(document.activeElement);
    const focused = hadFocus ? (document.activeElement as HTMLElement).dataset.focus : undefined;
    root.replaceChildren(topBar());
    if (phase === 'intro') {
      root.appendChild(
        startScreen({
          index: progress.index,
          total: progress.queue.length,
          onStart: start,
          onRestart: restart,
          labels: QUESTION_LABELS,
        }),
      );
      return;
    }
    if (phase === 'end') {
      root.appendChild(endView());
      root.querySelector<HTMLElement>('.end .title')?.focus({ preventScroll: true });
      return;
    }
    root.append(
      h(
        'div',
        { class: 'stage quiz-stage' },
        questionRow(wrong),
        helpArea(),
        phase === 'celebrate' ? celebration() : h('p', { class: 'message' }, message),
      ),
      isChoosing() ? optionsEl(wrong) : keypad(),
    );
    if (!hadFocus) return;
    if (phase === 'celebrate') {
      root.querySelector<HTMLElement>('.quiz-celebration')?.focus();
      return;
    }
    const same = focused === undefined ? null : root.querySelector<HTMLElement>(`[data-focus="${focused}"]`);
    if (same) same.focus();
    else focusSpeaker();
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
