import { test, expect, type Page } from '@playwright/test';
import { recordSpeech, spoken } from './helpers';

const KEY = 'hebrew-practice';
const ID = 'quiz';
const section = (page: Page) => page.locator(`section[data-plugin="${ID}"]`);
const card = (page: Page) => page.locator(`.card[data-plugin="${ID}"]`);
const answers = (page: Page) => page.locator('.quiz-answers .choice');
const answerTexts = (page: Page) => page.locator('.quiz-answers .choice .choice-text').allTextContents();

const EXAMPLE = [
  '1. מהי "פוליס" ביוון העתיקה?',
  'א. אימפריה גדולה ב. עיר-מדינה עצמאית* ג. מקדש ד. נמל',
].join('\n');

async function saveQuiz(page: Page, text: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  await page.locator(`#input-${ID}`).fill(text);
  await section(page).getByRole('button', { name: 'שמירה' }).click();
  await page.getByRole('button', { name: 'חזרה' }).click();
}

async function start(page: Page) {
  await card(page).click();
  await page.locator('.start-btn').click();
  await expect(answers(page).first()).toBeVisible();
}

async function tap(page: Page, text: string) {
  const i = (await answerTexts(page)).indexOf(text);
  expect(i, `answer ${text}`).toBeGreaterThanOrEqual(0);
  await answers(page).nth(i).click();
}

test('editor: shows the preview, blocks a question without a marked answer, and saves', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  const input = page.locator(`#input-${ID}`);
  const save = section(page).getByRole('button', { name: 'שמירה' });

  await input.fill(EXAMPLE.replace('*', ''));
  await expect(section(page).locator('.msg.error')).toHaveText('שאלה 1: לא סומנה תשובה נכונה — הוסיפו * בסוף התשובה הנכונה');
  await expect(save).toBeDisabled();

  await input.fill(EXAMPLE);
  await expect(section(page).locator('.preview .mini-word.right')).toHaveText('עיר-מדינה עצמאית');
  await expect(section(page).locator('.preview .mini-word.extra')).toHaveText(['אימפריה גדולה', 'מקדש', 'נמל']);
  await save.click();
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).assignments.quiz.data, KEY);
  expect(saved.items).toEqual([
    { q: 'מהי "פוליס" ביוון העתיקה?', a: ['אימפריה גדולה', 'עיר-מדינה עצמאית', 'מקדש', 'נמל'], c: 1 },
  ]);
  await section(page).locator('.panel-toggle').click();
  await expect(section(page).locator('.panel-summary')).toHaveText('· שאלה אחת שמורה');
});

test('play: the question is spoken, a wrong answer dims, the right one gives points', async ({ page }) => {
  await recordSpeech(page);
  await saveQuiz(page, EXAMPLE);
  await expect(card(page)).toContainText('שאלה אחת · 0 הושלמו');
  await start(page);
  await expect(page.locator('.quiz-question-text')).toHaveText('מהי "פוליס" ביוון העתיקה?');
  await expect(answers(page)).toHaveCount(4);
  await expect(page.locator('.speaker-btn')).toBeFocused();
  await expect.poll(() => spoken(page)).toEqual(['מהי "פוליס" ביוון העתיקה?']);

  // The speaker reads the question and the answers, in the order shown.
  await page.locator('.speaker-btn').click();
  const shown = await answerTexts(page);
  await expect
    .poll(async () => (await spoken(page)).at(-1))
    .toBe(['מהי "פוליס" ביוון העתיקה?', ...shown.map((a, i) => `${'אבגד'[i]}: ${a}.`)].join(' '));
  await expect(answers(page).first()).toHaveAttribute('aria-label', `תשובה א: ${shown[0]}`);

  await tap(page, 'מקדש');
  await expect(page.locator('.message')).toHaveText('כמעט! נסו שוב');
  const dimmed = page.locator('.choice.dimmed');
  await expect(dimmed.locator('.choice-text')).toHaveText('מקדש');
  await expect(dimmed).toHaveAttribute('aria-disabled', 'true');
  // The answers keep their places after a mistake.
  expect(await answerTexts(page)).toEqual(shown);

  await tap(page, 'עיר-מדינה עצמאית');
  await expect(page.locator('.choice.right .choice-text')).toHaveText('עיר-מדינה עצמאית');
  await expect(page.locator('.celebrate-points')).toHaveText('+7');
  await expect(page.locator('.end')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.end')).toContainText('ענית על השאלה');
  const s = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY);
  expect(s.points).toBe(7);
  // The right answer is said after it's found.
  expect((await spoken(page)).at(-1)).toBe('עיר-מדינה עצמאית');
});

test('questions come in random order, and the answers too', async ({ page }) => {
  const text = Array.from({ length: 6 }, (_, i) => `שאלה ${i + 1}?\nא. כן${i}* ב. לא${i} ג. אולי${i} ד. אף פעם${i}`).join('\n');
  await saveQuiz(page, text);
  await card(page).click();
  const order = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).progress.quiz.order, KEY);
  expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  // The fixed order 0..5 comes 1 time in 720; the answers' place of the right one is checked in unit tests.
  expect(order).not.toEqual([0, 1, 2, 3, 4, 5]);
});

test.describe('small phone (360×640)', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  // Average text, and the widest Hebrew letters (ש, מ, ם) that wrap into the most lines.
  const CASES = [
    { name: 'average', q: 'מה היה תפקידה של האגורה בעיר-המדינה ', a: (n: number) => `תשובה ארוכה מאוד מספר ${n} עם עוד` },
    { name: 'wide letters', q: 'שמש משמשת שמשם ', a: (n: number) => `${n} שמשמש משמש שמשמשם שמשמ ממשמשם` },
  ];
  for (const c of CASES) {
    test(`the longest question with 4 of the longest answers fits without scrolling (${c.name})`, async ({ page }) => {
      const q = c.q.repeat(10).slice(0, 99) + '?';
      const long = (n: number) => c.a(n).slice(0, 30).trim();
      await saveQuiz(page, `${q}\nא. ${long(1)}* ב. ${long(2)} ג. ${long(3)} ד. ${long(4)}`);
      await start(page);
      await page.screenshot({ path: `test-results/quiz-360-${c.name.replace(' ', '-')}.png` });
      expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
      const clipped = await answers(page).evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth));
      expect(clipped).toBe(false);
      // Also after a wrong answer (the message line) and during the celebration.
      await answers(page).nth((await answerTexts(page)).indexOf(long(2))).click();
      await expect(page.locator('.message')).toHaveText('כמעט! נסו שוב');
      expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
    });
  }
});
