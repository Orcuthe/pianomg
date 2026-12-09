import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/** The built app, opened with ?test so its parts can be read from the page. */
export const APP = new URL('../dist/index.html?test', import.meta.url).href;
export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

/** Open the app, play by the letter keys (A S D F G H J K are C4 to C5), add a piece and open its piece page. */
export async function openPiece(page: Page, piece = 'regression-tune.musicxml'): Promise<void> {
  await page.goto(APP);
  await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
  await page.evaluate(() => (location.hash = '#/settings'));
  await page.locator('#listeningSetting button[data-value=keys]').click();
  await page.evaluate(() => (location.hash = '#/pieces'));
  await page.setInputFiles('#addFile', fixture(piece));
  await page.getByText('Start practising').click({ timeout: 15_000 });
  await expect(page.locator('#ppCards li').first()).toBeVisible();
}

/** From the piece page, open an exercise by its card (Listen, Copy me, Learn the notes, Play in time). */
export async function openExercise(page: Page, name: string): Promise<void> {
  await page.locator('#ppCards li', { hasText: name }).first().locator('button').first().click();
  await closeIntro(page);
}

/** Switch exercise on the practice screen. */
export async function switchTo(page: Page, mode: 'listen' | 'copy' | 'wait' | 'along'): Promise<void> {
  await page.click('#modeButton');
  await page.locator(`#modeList button[data-mode=${mode}]`).first().click();
  await closeIntro(page);
  await expect.poll(() => app(page, (a) => a.practice.mode)).toBe(mode);
}

async function closeIntro(page: Page) {
  await page.waitForTimeout(800);
  if (await page.locator('#introClose').isVisible()) await page.click('#introClose');
  await page.waitForTimeout(300);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Read something from the app's parts (practice screen, sheet music, player): private fields included. */
export function app<T>(page: Page, read: (a: any) => T): Promise<T> {
  return page.evaluate(`(${read.toString()})(window.__pianomg)`) as Promise<T>;
}
