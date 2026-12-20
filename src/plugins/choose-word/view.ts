/**
 * The "בחרו את המילה" game screen: hear a word, tap the correctly spelled one
 * among 2–4 options. "איזו אות?" uses the same screen for letters, in any of
 * the app's languages (`ChooseViewOptions`).
 */
import { h, icon, delay, prefersReducedMotion } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { announce } from '../../ui/dialog';
import { defaultRng } from '../../core/rng';
import { pointsForMistakes } from '../../core/scoring';
import type { GameContext } from '../types';
import { startScreen, WORD_LABELS, type ItemLabels } from '../shared/start-screen';
import { LANGUAGES, type ForeignLang, type VoiceLang } from '../../core/scripts';
import { CELEBRATION_MS, MAX_DOTS } from '../shared/letter-game/view';
import { completeWord, isValidProgress, lastPlayed, newProgress, type RoundProgress } from '../shared/letter-game/progress';
import { choose, columnsFor, createChoiceRound, type ChoiceRound } from './round';

/** One item: the right option, the wrong ones, and what the voice says (the right option by default) in which language. */
export interface ChoiceItem {
  word: string;
  wrong: readonly string[];
  say?: string;
  /** Hebrew by default. */
  lang?: VoiceLang;
}

/** What the screen calls its items. */
export interface ChooseTexts extends ItemLabels {
  /** The speaker button's label. */
  speaker: string;
  /** The end screen's line. */
  done(total: number): string;
}

export const WORD_TEXTS: ChooseTexts = {
  ...WORD_LABELS,
  speaker: 'לשמוע את המילה',
  done: (n) => (n === 1 ? 'השלמת את המילה' : `השלמת את כל ${n} המילים`),
};

export interface ChooseViewOptions {
  /** Extra class on the screen (its own sizes). */
  className?: string;
  texts?: ChooseTexts;
}

type Phase = 'intro' | 'play' | 'celebrate' | 'end';

/** The option shaking orange right after a wrong tap. */
interface Highlight {
  wrong?: string;
}

/** `keys` identify the content for saved progress (one per item); progress resets when they change. */
export function mountChooseGame(
  container: HTMLElement,
  items: readonly ChoiceItem[],
  keys: readonly string[],
  ctx: GameContext,
  { className, texts = WORD_TEXTS }: ChooseViewOptions = {},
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

  let item: ChoiceItem = items[progress.order[progress.index]];
  const roundFor = (p: RoundProgress): ChoiceRound => {
    item = items[p.order[p.index]];
    return createChoiceRound(item.word, item.wrong, defaultRng);
  };
  let round: ChoiceRound = roundFor(progress);
  let phase: Phase = 'intro';

  const root = h('div', { class: `screen game compact choose${className ? ` ${className}` : ''}` });
  container.appendChild(root);

  /** Foreign languages this device surely can't speak: said once on the start screen. */
  const silent = new Set<ForeignLang>();
  const foreign = [...new Set(items.map((it) => it.lang ?? 'he'))].filter((l): l is ForeignLang => l !== 'he');
  for (const lang of foreign) {
    void ctx.speaker.canSpeak(lang).then((ok) => {
      if (ok || destroyed) return;
      silent.add(lang);
      // The voice list can arrive late: only add the line, so the Start button (and its focus) stays.
      if (phase !== 'intro') return;
      const stage = root.querySelector('.stage.center');
      stage?.querySelector('.choose-novoice')?.remove();
      stage?.appendChild(voiceNote()!);
    });
  }

  /** The text of an option or of the contrast card, in its own language and direction. */
  const optionText = (text: string) => {
    const lang = item.lang ?? 'he';
    const attrs = lang === 'he' ? {} : { lang, dir: LANGUAGES[lang].dir };
    return h('span', { class: 'choice-text', ...attrs }, text);
  };

  // ---------- actions ----------

  const speakItem = (it: ChoiceItem) => ctx.speaker.speak(it.say ?? it.word, it.lang ?? 'he');
  const speakCurrent = () => void speakItem(item);

  /** Keyboard and screen-reader users land on the speaker when a round starts. */
  const focusSpeaker = () => root.querySelector<HTMLElement>('.speaker-btn')?.focus({ preventScroll: true });

  function start() {
    ctx.sounds.unlock();
    phase = 'play';
    render();
    focusSpeaker();
    speakCurrent();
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
      render({ wrong: option });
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
    render();
    ctx.sounds.play('success');

    // Say the word again after a short pause — unless the kid skips ahead or
    // leaves first, so an old word never plays over the next one.
    const said = item;
    const repeated = new Promise<void>((resolve) => {
      repeatTimer = window.setTimeout(() => {
        repeatTimer = null;
        if (destroyed || phase !== 'celebrate') return resolve();
        void speakItem(said).then(resolve);
      }, 500);
    });
    const skipped = new Promise<void>((resolve) => (skipCelebration = resolve));
    // The right word next to the tried ones stays the time set on the edit screen; otherwise 1.6 s.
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
      speakCurrent();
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
    speakCurrent();
  }

  function restart() {
    announce('מתחילים מהתחלה');
    playAgain();
  }

  // ---------- rendering ----------

  function progressIndicator() {
    // While celebrating, the finished word is still the one shown ("1 / 20", not "2 / 20").
    const current = phase === 'celebrate' ? progress.index : Math.min(progress.index + 1, items.length);
    const label = texts.position(current, items.length);
    if (items.length > MAX_DOTS) {
      return h('div', { class: 'counter', role: 'img', 'aria-label': label, dir: 'ltr' }, `${current} / ${items.length}`);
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

  function speakerButton() {
    return h(
      'div',
      { class: 'speaker-wrap' },
      h(
        'button',
        { class: 'speaker-btn', type: 'button', 'aria-label': texts.speaker, onclick: speakCurrent },
        icon(ICONS.speaker, 'icon speaker-icon'),
      ),
      h('span', { class: 'speaker-label' }, 'לשמוע שוב'),
    );
  }

  function choicesEl(hl: Highlight) {
    const columns = columnsFor(round.options);
    const grid = h('div', { class: `choices${columns === 1 ? ' one' : ''}` });
    round.options.forEach((option, i) => {
      const right = round.solved && option === round.word;
      const dimmed = round.tried.includes(option) && hl.wrong !== option;
      // An odd last option in two columns sits centred, the same width as the others.
      const centred = columns === 2 && round.options.length % 2 === 1 && i === round.options.length - 1;
      const state = right ? ', נכון' : dimmed ? ', נוסתה' : '';
      const btn = h(
        'button',
        {
          class: `choice${right ? ' right' : ''}${hl.wrong === option ? ' wrong' : ''}${dimmed ? ' dimmed' : ''}${centred ? ' centred' : ''}`,
          type: 'button',
          'aria-label': `אפשרות ${i + 1}: ${option}${state}`,
          'data-option': i,
          ...(dimmed ? { 'aria-disabled': 'true' } : {}),
          onclick: () => void onChoose(option),
        },
        optionText(option),
        right ? h('span', { class: 'check-badge' }, icon(ICONS.check)) : null,
      );
      grid.appendChild(btn);
    });
    return grid;
  }

  function introView() {
    const screen = startScreen({ index: progress.index, total: items.length, onStart: start, onRestart: restart, labels: texts });
    const note = voiceNote();
    if (note) screen.appendChild(note);
    return screen;
  }

  /** "אין קול בערבית במכשיר הזה" when the device can't speak a language of the list. */
  function voiceNote() {
    if (silent.size === 0) return null;
    const names = foreign.filter((l) => silent.has(l)).map((l) => LANGUAGES[l].name);
    return h('p', { class: 'muted choose-novoice' }, `אין קול ב${names.join(' וב')} במכשיר הזה`);
  }

  function endView() {
    return h(
      'div',
      { class: 'stage center end' },
      icon(ICONS.star, 'icon end-star'),
      h('h1', { class: 'title', tabindex: -1 }, 'כל הכבוד!'),
      h('p', { class: 'muted big' }, texts.done(items.length)),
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

  function celebration() {
    const tried = round.tried.length > 0;
    // The contrast card is inside a button, so screen readers hear it here instead.
    announce(`כל הכבוד! ${lastPoints} נקודות.${tried ? ` ${round.word}, ולא ${round.tried.join(', ')}` : ''}`);
    return h(
      'button',
      {
        class: 'celebration',
        type: 'button',
        'aria-label': 'למילה הבאה',
        onclick: () => skipCelebration?.(),
      },
      tried ? null : icon(ICONS.star, 'icon burst b1'),
      tried ? null : icon(ICONS.star, 'icon burst b2'),
      tried ? null : icon(ICONS.star, 'icon burst b3'),
      h('span', { class: 'celebrate-points', dir: 'ltr' }, `+${lastPoints}`),
      tried ? contrastCard() : h('span', { class: 'celebrate-text' }, 'כל הכבוד!'),
    );
  }

  /** The right word (✓) above the wrong words that were tried (crossed out). No text. */
  function contrastCard() {
    return h(
      'span',
      { class: 'word-contrast' },
      h(
        'span',
        { class: 'word-tile right' },
        optionText(round.word),
        h('span', { class: 'check-badge' }, icon(ICONS.check)),
      ),
      h(
        'span',
        { class: 'word-contrast-tried' },
        ...round.tried.map((w) => h('span', { class: 'word-tile crossed' }, optionText(w))),
      ),
    );
  }

  function render(hl: Highlight = {}) {
    if (destroyed) return;
    // Re-rendering replaces the buttons; keep keyboard focus in the game (same option when it's still there).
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
    root.appendChild(
      h(
        'div',
        { class: 'stage' },
        phase === 'celebrate' ? celebration() : speakerButton(),
        h('p', { class: 'message' }, phase === 'play' ? message : ''),
      ),
    );
    // Long words take one column; together with the contrast card they don't fit a small phone,
    // so the card (which already shows the right word and the tried ones) replaces the options.
    if (phase === 'celebrate' && round.tried.length > 0 && columnsFor(round.options) === 1) {
      if (hadFocus) root.querySelector<HTMLElement>('.celebration')?.focus();
      return;
    }
    const grid = choicesEl(hl);
    root.appendChild(grid);
    if (hadFocus) {
      const same = focused === undefined ? null : grid.querySelector<HTMLElement>(`.choice[data-option="${focused}"]`);
      (same ?? grid.querySelector<HTMLElement>('.choice'))?.focus();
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
