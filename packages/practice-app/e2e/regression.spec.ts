import { expect, test } from '@playwright/test';
import { app, openExercise, openPiece, switchTo } from './app.js';

// The regression suite: things that have gone wrong before, checked in the real app.

test.describe('the music as drawn', () => {
  test('every bar is drawn once: none doubled, none lost (an empty bar included)', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Listen');
    const drawn = await app(page, (a) => a.practice.sheet.drawn.map((d: { source: number }) => d.source));
    expect(drawn).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test('repeats and endings: the bars as printed, each once', async ({ page }) => {
    await openPiece(page, 'minuet-endings.musicxml');
    await openExercise(page, 'Listen');
    const { drawn, written } = await app(page, (a) => ({
      drawn: a.practice.sheet.drawn.length,
      written: a.practice.score.writtenMeasures?.length ?? a.practice.score.measures.length,
    }));
    expect(drawn).toBe(written);
  });

  test('a loop is written out round after round, with no empty count-in bars', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play in time');
    await page.click('#loopToggle');
    await page.selectOption('#loopFromBar', { value: '2' });
    await page.selectOption('#loopToBar', { value: '3' });
    await page.click('#loopApply');
    await expect.poll(() => app(page, (a) => a.practice.sheet.drawn.length)).toBeGreaterThan(2);
    const sources = await app(page, (a) => a.practice.sheet.drawn.map((d: { source: number | null }) => d.source));
    expect(sources.every((s: number | null) => s === 2 || s === 3)).toBe(true);
    expect(sources.length % 2).toBe(0);
  });

  test('Copy me starts on its first bar of music, not an empty bar', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Copy me');
    const { first, from } = await app(page, (a) => ({ first: a.practice.sheet.drawn[0]?.source, from: a.practice.coach.chunk.from }));
    expect(first).toBe(from);
  });
});

test.describe('count-ins and the place marker', () => {
  test('Play in time counts in, then starts from the first beat, with the marker waiting on the first note', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play in time');
    expect(await app(page, (a) => a.practice.sheet.current)).toBe(0);
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state)).toBe('counting-in');
    expect(await app(page, (a) => a.practice.sheet.current)).toBe(0);
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    const at = await app(page, (a) => a.practice.player.position);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(2);
    await page.click('#playButton');
  });

  test('the marker is never ahead of the music as heard', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Listen');
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(250);
      const { step, heard } = await app(page, (a) => {
        const p = a.practice;
        const lag = a.audio.soundDelay / (60 / Math.max(1, p.player.tempo.currentBpm));
        return { step: p.sheet.map[p.sheet.current]?.beat ?? 0, heard: p.player.position - lag };
      });
      expect(step).toBeLessThanOrEqual(heard + 0.05);
    }
    await page.click('#playButton');
  });

  test('scrolling music has the same wide place marker', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Listen');
    await page.click('#sheetLayoutToggle');
    const width = await page.waitForFunction(() => {
      const block = document.querySelector<HTMLElement>('#sheet .pianomg-play-line');
      return block ? block.getBoundingClientRect().width : 0;
    });
    expect(await width.jsonValue()).toBeGreaterThanOrEqual(12);
  });
});

test.describe('marks on the music', () => {
  test('a new exercise starts with no colours left on the music', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Learn the notes');
    // Right hand only: its first notes are E4 and G4 (D and G on the letter keys).
    await page.click('#tickLeft');
    // Letter keys are not notes while a tick box has focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(500);
    await page.keyboard.press('KeyD');
    await page.waitForTimeout(400);
    await page.keyboard.press('KeyG');
    await expect.poll(() => app(page, (a) => a.practice.sheet.marked.length)).toBeGreaterThan(0);
    await switchTo(page, 'along');
    expect(await app(page, (a) => a.practice.sheet.marked.length)).toBe(0);
  });

  test('a note tied over the barline is marked with the note before it', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Learn the notes');
    await page.click('#tickLeft');
    // Letter keys are not notes while a tick box has focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(500);
    // E4, G4, then C5 tied over into bar 4.
    for (const key of ['KeyD', 'KeyG', 'KeyK']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
    }
    // Two noteheads gold: the C5 and the C5 it is tied to (plus E4 and G4 before).
    await expect.poll(() => app(page, (a) => a.practice.sheet.marked.filter((m: { el: Element }) => /url\(#pianomgGold\)/.test(m.el.getAttribute('fill') ?? '')).length)).toBeGreaterThanOrEqual(4);
  });
});

test.describe('loops', () => {
  test('Loop opens its bars, and the loop goes round those bars', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play in time');
    await page.click('#loopToggle');
    await expect(page.locator('#loopSheet')).toBeVisible();
    await page.selectOption('#loopFromBar', { value: '5' });
    await page.selectOption('#loopToBar', { value: '6' });
    await page.click('#loopApply');
    const loop = await app(page, (a) => a.practice.player.loop);
    const bars = await app(page, (a) => [a.practice.score.measures[5].start, a.practice.score.measures[6].start + a.practice.score.measures[6].duration]);
    expect([loop.start, loop.end]).toEqual(bars);
    // Tapping Loop again shows the bars now looping, and can stop.
    await page.click('#loopToggle');
    await expect(page.locator('#loopStop')).toBeVisible();
    await page.click('#loopStop');
    expect(await app(page, (a) => a.practice.player.loop)).toBeNull();
  });

  test('in Copy me, Loop chooses bars to copy in one go, then back to learning', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Copy me');
    await page.click('#loopToggle');
    await page.selectOption('#loopFromBar', { value: '5' });
    await page.selectOption('#loopToBar', { value: '7' });
    await page.click('#loopApply');
    expect(await app(page, (a) => [a.practice.coach.practising, a.practice.coach.chunk.from, a.practice.coach.chunk.to])).toEqual([true, 5, 7]);
    await page.click('#loopToggle');
    await page.click('#loopStop');
    expect(await app(page, (a) => a.practice.coach.practising)).toBe(false);
  });
});

test.describe('buttons and keys', () => {
  test('middle C presses Play', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play in time');
    await page.waitForTimeout(1200);
    await page.keyboard.press('KeyA');
    await expect.poll(() => app(page, (a) => a.practice.player.isPlaying), { timeout: 5_000 }).toBe(true);
    await page.click('#playButton');
  });
});

test.describe('sleep', () => {
  test('asleep after ten minutes left alone, not before; a tap wakes it and presses nothing else', async ({ page }) => {
    await page.clock.install();
    await openPiece(page);
    const before = await page.evaluate(() => location.hash);
    await page.clock.fastForward('09:00');
    await page.clock.runFor(16_000);
    await expect(page.locator('#sleep')).toBeHidden();
    await page.clock.fastForward('02:00');
    await page.clock.runFor(16_000);
    await expect(page.locator('#sleep')).toBeVisible();
    await page.mouse.click(500, 450);
    await page.clock.runFor(500);
    await expect(page.locator('#sleep')).toBeHidden();
    expect(await page.evaluate(() => location.hash)).toBe(before);
  });
});

test.describe('speed and the learning style', () => {
  test('Traditional: − and + move 10% at a time, and note names are off', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play in time');
    await app(page, (a) => a.practice.player.setSpeed(0.75));
    await page.click('#speedUp');
    await expect(page.locator('#speedMore')).toHaveText('80%');
    await page.click('#speedUp');
    await expect(page.locator('#speedMore')).toHaveText('90%');
    await page.click('#speedDown');
    await expect(page.locator('#speedMore')).toHaveText('80%');
    expect(await app(page, (a) => a.practice.player.speed)).toBeCloseTo(0.8);
    expect(await app(page, (a) => [a.practice.look().noteNames, a.practice.loopSpeedsUp()])).toEqual([false, false]);
  });

  test('Casual: Carry on plays with the band from 75%; 5% steps, note names and a loop that speeds up', async ({ page }) => {
    await openPiece(page);
    await page.click('#ppOptionsButton');
    await page.locator('#ppOptions button[data-style=casual]').first().click();
    await page.keyboard.press('Escape');
    await page.locator('#ppCarry').click();
    await page.waitForTimeout(800);
    if (await page.locator('#introClose').isVisible()) await page.click('#introClose');
    expect(await app(page, (a) => [a.practice.mode, a.practice.player.speed, a.practice.settings.backing !== 'off'])).toEqual(['along', 0.75, true]);
    await page.click('#speedUp');
    await expect(page.locator('#speedMore')).toHaveText('80%');
    expect(await app(page, (a) => [a.practice.look().noteNames, a.practice.loopSpeedsUp()])).toEqual([true, true]);
  });
});
