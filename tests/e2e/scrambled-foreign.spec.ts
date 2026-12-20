import { test, expect } from '@playwright/test';
import { recordSpeech, saveWords, spoken, spokenLangs, startGame, tapTile } from './helpers';

const section = '[data-plugin="scrambled-words"]';

test.beforeEach(async ({ page }) => recordSpeech(page));

test('an Arabic word: Arabic voice and font, letters placed right to left', async ({ page }) => {
  await saveWords(page, ['دورة']);
  await startGame(page);
  await expect.poll(() => spoken(page)).toEqual(['دورة']);
  expect(await spokenLangs(page)).toEqual(['ar']);
  await expect(page.locator('.tray .tile .tile-text').first()).toHaveAttribute('lang', 'ar');
  // Named by its own text in Arabic, not by a Hebrew aria-label.
  await expect(page.locator('.tray .tile').first()).not.toHaveAttribute('aria-label');
  await expect(page.getByRole('button', { name: 'האות ة' })).toHaveCount(1);
  await expect(page.locator('.slots')).toHaveAttribute('dir', 'rtl');
  for (const letter of ['د', 'و', 'ر', 'ة']) await tapTile(page, letter);
  await expect(page.locator('.celebrate-points')).toHaveText('+10');
  // The first letter sits on the right.
  const xs = await page.locator('.slot.locked').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect(xs[0]).toBeGreaterThan(xs[3]);
});

test('an English word: English voice, letters placed left to right', async ({ page }) => {
  await saveWords(page, ['book']);
  await startGame(page);
  await expect.poll(() => spokenLangs(page)).toEqual(['en-US']);
  expect(await spoken(page)).toEqual(['book']);
  await expect(page.locator('.slots')).toHaveAttribute('dir', 'ltr');
  await tapTile(page, 'o');
  // "o" isn't the first letter: a mistake, nothing placed.
  await expect(page.locator('.message')).toHaveText('כמעט! נסו שוב');
  await expect(page.locator('.slot.locked')).toHaveCount(0);
  await expect(page.locator('.tray .tile.away')).toHaveCount(0);
  for (const letter of ['b', 'o', 'o', 'k']) await tapTile(page, letter);
  await expect(page.locator('.celebrate-points')).toHaveText('+7');
  const xs = await page.locator('.slot.locked').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect(xs[0]).toBeLessThan(xs[3]);
});

test('the editor explains an Arabic word whose letters join', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'עריכת משימות' }).click();
  await page.locator('#input-scrambled-words').fill('ورد\nكتب');
  await expect(page.locator(`section${section} .msg.error`)).toContainText('שורה 2: "كتب": בערבית אפשר כרגע רק מילים');
  await expect(page.locator(`section${section}`).getByRole('button', { name: 'שמירה' })).toBeDisabled();
});

test('a phone without the Arabic voice says so on the start screen', async ({ page }) => {
  await page.addInitScript(() => {
    const synth = window.speechSynthesis as unknown as { getVoices: () => unknown[] };
    synth.getVoices = () => [{ lang: 'he-IL', name: 'he', localService: true }];
  });
  await saveWords(page, ['ورد', 'כַּעַס']);
  await page.locator(`.card${section}`).click();
  await expect(page.locator('.voice-missing')).toHaveText('אין קול בערבית במכשיר הזה');
});
