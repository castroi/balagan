import { test, expect, type Page } from '@playwright/test';
import { recordSpeech, spoken } from './helpers';

const KEY = 'hebrew-practice';
const ID = 'multiplication';
const section = (page: Page) => page.locator(`section[data-plugin="${ID}"]`);
const card = (page: Page) => page.locator(`.card[data-plugin="${ID}"]`);
const options = (page: Page) => page.locator('.mul-options .choice');

interface Saved {
  points: number;
  progress: { queue: { k: string; d?: boolean }[]; index: number; roundPoints: number; levels: Record<string, number> };
}
const saved = (page: Page) =>
  page.evaluate(
    ([key, id]) => {
      const s = JSON.parse(localStorage.getItem(key)!);
      return { points: s.points, progress: s.progress[id] };
    },
    [KEY, ID] as const,
  ) as Promise<Saved>;

async function saveTables(page: Page, text: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  await page.locator(`#input-${ID}`).fill(text);
  await section(page).getByRole('button', { name: 'שמירה' }).click();
  await page.getByRole('button', { name: 'חזרה' }).click();
}

/** Puts one fact at the given level in every question, then opens the game. */
async function playAt(page: Page, k: string, level: number, table: number, d = false) {
  await page.addInitScript(
    ([key, id, k, level, table, d]) => {
      if (localStorage.getItem(key)) return;
      const progress = {
        fp: String(table),
        queue: Array.from({ length: 10 }, () => (d ? { k, d } : { k })),
        index: 0,
        roundPoints: 0,
        done: false,
        levels: { [k]: level },
      };
      const assignments = { [id]: { v: 1, data: { tables: [table] } } };
      localStorage.setItem(key, JSON.stringify({ schema: 1, points: 0, assignments, progress: { [id]: progress } }));
    },
    [KEY, ID, k, level, table, d] as const,
  );
  await page.goto('/');
  await card(page).click();
  await page.locator('.start-btn').click();
}

/** The numbers of the exercise on the screen: "6 × 8 =" or "48 : 6 =". */
async function exercise(page: Page) {
  const text = await page.locator('.mul-equation span').first().textContent();
  const [x, op, y] = text!.split(' ');
  return op === '×' ? Number(x) * Number(y) : Number(x) / Number(y);
}

async function typeAnswer(page: Page, n: number) {
  for (const digit of String(n)) await page.locator('.mul-keypad').getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'בדיקה' }).click();
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);

test('editor: blocks a wrong number, shows the exercises, and saves', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  const input = page.locator(`#input-${ID}`);
  await input.fill('2, 12');
  await expect(section(page).locator('.msg.error')).toContainText('"12"');
  await expect(section(page).getByRole('button', { name: 'שמירה' })).toBeDisabled();
  await input.fill('2, 10');
  await expect(section(page).locator('.preview-title')).toContainText('19 תרגילי כפל');
  await section(page).getByRole('button', { name: 'שמירה' }).click();
  await section(page).locator('.panel-toggle').click();
  await expect(section(page).locator('.panel-summary')).toHaveText('· 2 כפולות שמורות');
});

test('a new fact: picture and 4 answers; a wrong one dims, the right one gives points', async ({ page }) => {
  await recordSpeech(page);
  await playAt(page, '3x4', 0, 4);
  await expect(page.locator('.speaker-btn')).toBeFocused();
  await expect.poll(() => spoken(page)).toEqual(['3 פעמים 4']);
  await expect(page.locator('.mul-group')).toHaveCount(3);
  await expect(page.locator('.mul-dot')).toHaveCount(12);
  await expect(page.locator('.mul-hint')).toHaveText('4 + 4 + 4');
  await expect(options(page)).toHaveCount(4);

  const shown = await options(page).locator('.choice-text').allTextContents();
  await options(page).nth(shown.findIndex((t) => t !== '12')).click();
  await expect(page.locator('.message')).toHaveText('כמעט! נסו שוב');
  await expect(page.locator('.choice.dimmed')).toHaveAttribute('aria-disabled', 'true');
  expect(await options(page).locator('.choice-text').allTextContents()).toEqual(shown);

  await options(page).nth(shown.indexOf('12')).click();
  await expect(page.locator('.mul-answer')).toHaveText('12');
  await expect(page.locator('.celebrate-points')).toHaveText('+7');
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe('3 כפול 4 שווה 12');
  expect((await saved(page)).points).toBe(7);
});

test('choosing without a picture: it appears after a mistake, and the answers stay in place', async ({ page }) => {
  await playAt(page, '6x8', 1, 8);
  await expect(page.locator('.mul-groups')).toHaveCount(0);
  // The answers' tray, not a button: a wrong button shakes, so its own position changes for a moment.
  const tray = page.locator('.mul-options');
  const before = await tray.boundingBox();
  const shown = await options(page).locator('.choice-text').allTextContents();
  await options(page).nth(shown.findIndex((t) => t !== '48')).click();
  await expect(page.locator('.mul-hint')).toHaveText('5 × 8 + 8');
  expect(await tray.boundingBox()).toEqual(before);
});

test('typing: a mistake shows the answer, and typing it goes on', async ({ page }) => {
  await playAt(page, '6x8', 2, 8);
  await typeAnswer(page, 42);
  await expect(page.locator('.message')).toHaveText('כמעט! כתבו 48');
  await expect(page.locator('.mul-hint')).toContainText('= 48');
  await expect(page.locator('.mul-answer')).toHaveText('?');
  await typeAnswer(page, 48);
  await expect(page.locator('.celebrate-points')).toHaveText('+7');
  expect((await saved(page)).progress.levels['6x8']).toBe(1);
});

test('division: a triangle with a missing number', async ({ page }) => {
  await recordSpeech(page);
  await playAt(page, '6x8', 3, 8, true);
  await expect(page.locator('.mul-triangle .top')).toHaveText('48');
  await expect(page.locator('.mul-corner.missing')).toHaveText('?');
  await expect.poll(async () => (await spoken(page))[0]).toMatch(/^48 חלקי [68]$/);
  await typeAnswer(page, await exercise(page));
  await expect(page.locator('.celebrate-points')).toHaveText('+10');
  expect((await saved(page)).progress.levels['6x8']).toBe(4);
});

test('a whole round, then continue and restart keep what the child knows', async ({ page }) => {
  await recordSpeech(page);
  await saveTables(page, '2');
  await expect(card(page)).toContainText('יודעים 0 מתוך 10 תרגילים');
  await card(page).click();
  await expect(page.locator('.start-btn')).toContainText('התחלה');
  await page.locator('.start-btn').click();

  const answer = async () => {
    const n = await exercise(page);
    if ((await options(page).count()) > 0) {
      const shown = await options(page).locator('.choice-text').allTextContents();
      await options(page).nth(shown.indexOf(String(n))).click();
    } else await typeAnswer(page, n);
    await expect(page.locator('.celebrate-points')).toHaveText('+10');
    await page.locator('.quiz-celebration').click();
  };

  await answer();
  await expect(page.locator('.dot.done')).toHaveCount(1);
  await page.getByRole('button', { name: 'חזרה לבית' }).click();
  await card(page).click();
  await expect(page.locator('.start-btn')).toContainText('ממשיכים');
  await expect(page.locator('.stage.center')).toContainText('שאלה 2 מתוך 10');

  const before = await saved(page);
  await page.getByRole('button', { name: 'מתחילים מהתחלה' }).click();
  await expect(page.locator('.speaker-btn')).toBeFocused();
  const after = await saved(page);
  expect(after.points).toBe(10);
  expect(after.progress).toMatchObject({ index: 0, roundPoints: 0, levels: before.progress.levels });
  expect(after.progress.queue[0].k).not.toBe(before.progress.queue[1].k);

  for (let i = 0; i < 10; i++) await answer();
  await expect(page.locator('.end')).toContainText('100 נקודות');
  await page.getByRole('button', { name: 'חזרה לבית' }).last().click();
  await expect(card(page)).toContainText('יודעים 3 מתוך 10 תרגילים');

  // Another table: what is known stays.
  await saveTables(page, '2, 10');
  await expect(card(page)).toContainText('יודעים 3 מתוך 19 תרגילים');
});

test.describe('small phone (360×640)', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  const CASES = [
    { name: 'picture', k: '3x4', level: 0, table: 4 },
    { name: 'five groups of ten', k: '5x10', level: 0, table: 10 },
    { name: 'ten groups of ten', k: '10x10', level: 0, table: 10 },
    { name: 'nine groups', k: '8x9', level: 0, table: 8 },
    { name: 'typing', k: '10x10', level: 2, table: 10 },
    { name: 'division', k: '10x10', level: 3, table: 10, d: true },
  ];
  for (const c of CASES) {
    test(`fits without scrolling, also after a mistake: ${c.name}`, async ({ page }) => {
      await playAt(page, c.k, c.level, c.table, c.d);
      const name = c.name.replaceAll(' ', '-');
      await page.screenshot({ path: `test-results/mul-360-${name}.png` });
      expect(await fits(page)).toBe(true);
      const n = await exercise(page);
      if (c.level < 2) {
        const shown = await options(page).locator('.choice-text').allTextContents();
        await options(page).nth(shown.findIndex((t) => t !== String(n))).click();
      } else await typeAnswer(page, 99);
      await expect(page.locator('.message')).toContainText('כמעט!');
      await expect(page.locator('.mul-answer')).toHaveText('?');
      await page.screenshot({ path: `test-results/mul-360-${name}-mistake.png` });
      expect(await fits(page)).toBe(true);
      // Everything under the exercise stays inside its own space.
      const overflow = await page.locator('.mul-help, .mul-equation').evaluateAll((els) =>
        els.some((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1),
      );
      expect(overflow).toBe(false);
    });
  }
});
