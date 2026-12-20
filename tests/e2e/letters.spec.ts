import { test, expect, type Page } from '@playwright/test';
import { buildShareLink, decodeShare } from '../../src/platform/share-codec';
import { recordSpeech, spoken, spokenLangs } from './helpers';

const KEY = 'hebrew-practice';
const ID = 'letters';
const section = (page: Page) => page.locator(`section[data-plugin="${ID}"]`);
const card = (page: Page) => page.locator(`.card[data-plugin="${ID}"]`);
const choices = (page: Page) => page.locator('.choices .choice');

async function saveLetters(page: Page, text: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  await page.locator(`#input-${ID}`).fill(text);
  await section(page).getByRole('button', { name: 'שמירה' }).click();
  await page.getByRole('button', { name: 'חזרה' }).click();
}

async function start(page: Page) {
  await card(page).click();
  await page.locator('.start-btn').click();
  await expect(choices(page).first()).toBeVisible();
}

/** Taps the option showing exactly this letter. */
async function tap(page: Page, letter: string) {
  const texts = await choices(page).allTextContents();
  const i = texts.indexOf(letter);
  expect(i, `option ${letter}`).toBeGreaterThanOrEqual(0);
  await choices(page).nth(i).click();
}

// A recorded voice: headless voices differ between Chromium and WebKit.
test.beforeEach(async ({ page }) => {
  await recordSpeech(page);
});

test.describe('editor', () => {
  test('shows the preview, offers each line in its own voice and saves', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'עריכת משימות' }).click();
    await page.locator(`#input-${ID}`).fill('ذ, د ز ر (ذال)\nb d p q');
    await expect(section(page).locator('.preview .mini-word.right')).toHaveText(['ذ', 'b']);
    await expect(section(page).locator('.preview .mini-word.right').first()).toHaveAttribute('lang', 'ar');
    await section(page).getByRole('button', { name: 'שמירה' }).click();
    const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).assignments.letters.data, KEY);
    expect(saved.items).toEqual([
      { l: 'ذ', w: ['د', 'ز', 'ر'], s: 'ذال' },
      { l: 'b', w: ['d', 'p', 'q'] },
    ]);
    await expect(page.locator(`#input-${ID}`)).toHaveValue('ذ د ز ر (ذال)\nb d p q');
    await section(page).locator('.chip').first().click();
    await expect.poll(() => spokenLangs(page)).toContain('ar');
  });

  test('blocks a line mixing languages', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'עריכת משימות' }).click();
    await page.locator(`#input-${ID}`).fill('b ب');
    await expect(section(page).locator('.msg.error')).toHaveText(
      'שורה 1: כל האותיות בשורה צריכות להיות באותה שפה (עברית, ערבית או אנגלית)',
    );
    await expect(section(page).getByRole('button', { name: 'שמירה' })).toBeDisabled();
  });
});

test.describe('game', () => {
  test('says the letter name in Arabic, a wrong tap dims, the right one scores 7', async ({ page }) => {
    await saveLetters(page, 'ذ د ز ر (ذال)');
    await expect(card(page)).toContainText('אות אחת');
    await start(page);
    await expect.poll(() => spoken(page)).toEqual(['ذال']);
    expect(await spokenLangs(page)).toEqual(['ar']);
    await expect(choices(page)).toHaveCount(4);
    await expect(choices(page).locator('.choice-text').first()).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('button', { name: 'לשמוע את האות' })).toBeVisible();

    await tap(page, 'د');
    await expect(page.locator('.message')).toHaveText('כמעט! נסו שוב');
    await expect(page.locator('.choice.dimmed')).toHaveCount(1);
    await tap(page, 'ذ');
    await expect(page.locator('.celebrate-points')).toHaveText('+7');
    // The contrast card: the right letter, the tried one crossed out.
    await expect(page.locator('.word-tile.right')).toHaveText('ذ');
    await expect(page.locator('.word-tile.crossed')).toHaveText('د');
    await page.locator('.celebration').click();
    await expect(page.locator('.end .title')).toHaveText('כל הכבוד!');
    await expect(page.locator('.end')).toContainText('השלמת את האות');
  });

  test('an English line uses the English voice and fits without scrolling', async ({ page }) => {
    await saveLetters(page, 'b d p q');
    await start(page);
    await expect.poll(() => spokenLangs(page)).toEqual(['en-US']);
    expect(await spoken(page)).toEqual(['b']);
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
    for (const box of await choices(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(box).toBeGreaterThanOrEqual(44);
    }
  });

  test('a phone without the Arabic voice says so on the start screen', async ({ page }) => {
    await page.addInitScript(() => {
      const synth = window.speechSynthesis as unknown as { getVoices: () => unknown[] };
      synth.getVoices = () => [{ lang: 'he-IL', name: 'he', localService: true }];
    });
    await saveLetters(page, 'ذ د (ذال)');
    await card(page).click();
    await expect(page.locator('.choose-novoice')).toHaveText('אין קול בערבית במכשיר הזה');
  });
});

test.describe('share link', () => {
  test('the share link carries the letters and loads on a new device', async ({ page, baseURL }) => {
    const link = buildShareLink(`${baseURL}/`, {
      assignments: { letters: { v: 1, d: { items: [{ l: 'ذ', w: ['د'], s: 'ذال' }, { l: 'b', w: ['d'] }] } } },
    });
    const decoded = decodeShare(link);
    expect(decoded.ok && decoded.payload.assignments.letters).toEqual({
      v: 1,
      d: { items: [{ l: 'ذ', w: ['د'], s: 'ذال' }, { l: 'b', w: ['d'] }] },
    });
    await page.goto('/');
    await page.evaluate((hash) => (location.hash = hash), new URL(link).hash);
    await expect(card(page)).toContainText('2 אותיות');
  });
});

test.describe('small phone (360×640)', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('4 big letters in 2 rows, and the contrast card after 3 wrong taps, without scrolling', async ({ page }) => {
    await saveLetters(page, 'ذ د ز ر (ذال)');
    await start(page);
    const tops = await choices(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
    for (const [i, wrong] of ['د', 'ز', 'ر'].entries()) {
      await tap(page, wrong);
      await expect(page.locator('.choice.dimmed')).toHaveCount(i + 1);
    }
    await tap(page, 'ذ');
    await expect(page.locator('.celebrate-points')).toHaveText('+5');
    await expect(page.locator('.word-tile.crossed')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(false);
  });
});
