import { h, icon } from '../../ui/dom';
import { ICONS } from '../../ui/icons';
import { LANGUAGES } from '../../core/scripts';
import { itemLang, type LettersData } from './parse';

/** "מה הילד יראה": each line's right letter (green, ✓), its wrong letters (dashed), and what the voice says. */
export function previewLetters(data: LettersData): HTMLElement {
  return h(
    'div',
    { class: 'preview' },
    h('span', { class: 'preview-title' }, 'מה הילד יראה:'),
    ...data.items.map((item) => {
      const lang = itemLang(item);
      const attrs = lang === 'he' ? {} : { lang, dir: LANGUAGES[lang].dir };
      return h(
        'div',
        { class: 'preview-row' },
        h(
          'span',
          { class: 'preview-tiles' },
          h('span', { class: 'mini-word right', title: 'האות הנכונה', ...attrs }, item.l, icon(ICONS.check, 'icon mini-check')),
          ...item.w.map((w) => h('span', { class: 'mini-word extra', title: 'אות שגויה', ...attrs }, w)),
        ),
        h(
          'span',
          { class: 'preview-count' },
          icon(ICONS.speaker, 'icon mini-check'),
          ' ',
          h('span', attrs, item.s ?? item.l),
        ),
      );
    }),
  );
}
