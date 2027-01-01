import { expect, test } from '@playwright/test';
import { APP, app, openExercise, openPiece, switchTo } from './app.js';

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
    await openExercise(page, 'Play Along');
    await page.click('#loopToggle');
    await page.selectOption('#loopFromBar', { value: '2' });
    await page.selectOption('#loopToBar', { value: '3' });
    await page.click('#loopApply');
    await expect.poll(() => app(page, (a) => a.practice.sheet.drawn.length)).toBeGreaterThan(2);
    const sources = await app(page, (a) => a.practice.sheet.drawn.map((d: { source: number | null }) => d.source));
    expect(sources.every((s: number | null) => s === 2 || s === 3)).toBe(true);
    expect(sources.length % 2).toBe(0);
  });

  test('Copy Me starts on its first bar of music, not an empty bar', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Copy Me');
    const { first, from } = await app(page, (a) => ({ first: a.practice.sheet.drawn[0]?.source, from: a.practice.coach.chunk.from }));
    expect(first).toBe(from);
  });
});

test.describe('count-ins and the place marker', () => {
  test('Play Along counts in, then starts from the first beat, with the marker waiting on the first note', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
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
  /** Play Along at my own pace, right hand only, at full speed, playing. Its first notes are E4 G4 C5 (D G K). */
  async function ownPaceRightHand(page: import('@playwright/test').Page) {
    await openPiece(page);
    await openExercise(page, 'Play Along');
    if ((await page.locator('#ownPace').getAttribute('aria-pressed')) !== 'true') await page.click('#ownPace');
    await page.click('#tickLeft');
    await app(page, (a) => a.practice.player.setSpeed(1));
    // Letter keys are not notes while a control has focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.click('#playButton');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // Past the count-in and the two empty bars, to the first note, where the music waits.
    await expect.poll(() => app(page, (a) => a.practice.player.position), { timeout: 20_000 }).toBeGreaterThan(7.5);
  }
  const played = (page: import('@playwright/test').Page) =>
    app(page, (a) => a.practice.sheet.marked.filter((m: { el: Element }) => !!m.el.getAttribute('fill') && m.el.getAttribute('fill') !== 'none').length);

  test('a new exercise starts with no colours left on the music', async ({ page }) => {
    await ownPaceRightHand(page);
    for (const key of ['KeyD', 'KeyG']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(500);
    }
    await expect.poll(() => app(page, (a) => a.practice.sheet.marked.length)).toBeGreaterThan(0);
    await page.click('#playButton');
    await switchTo(page, 'listen');
    expect(await app(page, (a) => a.practice.sheet.marked.length)).toBe(0);
  });

  test('a note tied over the barline is marked with the note before it', async ({ page }) => {
    await ownPaceRightHand(page);
    // E4, G4, then C5 tied over into bar 4: the C5 at the start of bar 4 (beat 12) takes the colour too.
    for (const key of ['KeyD', 'KeyG', 'KeyK']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(500);
    }
    await expect.poll(() => played(page)).toBeGreaterThan(0);
    // The same colour as the C5 it's tied from (beat 10), and not the hand colour of a note not yet played (the G4
    // at beat 14), which every note has until it's marked (and again once a loop comes round).
    const fills = () =>
      app(page, (a) => ([[10, 72], [12, 72], [14, 67]] as const).map(([beat, midi]) => a.practice.sheet.noteheadsAt(beat, midi).map((el: Element) => el.getAttribute('fill')).join()));
    await expect.poll(async () => { const [from, tied, unplayed] = await fills(); return [from === unplayed, tied === from]; }).toEqual([false, true]);
    await page.click('#playButton');
  });
});

test.describe('Learn the Notes, now Play Along at my own pace', () => {
  test('three exercises; the own-pace switch makes the music wait, and its runs are kept as notes runs', async ({ page }) => {
    await openPiece(page);
    await expect(page.locator('#ppCards li')).toHaveText([/Listen/, /Copy Me/, /Play Along/]);
    await openExercise(page, 'Play Along');
    await expect(page.locator('#ownPace')).toBeVisible();
    await page.click('#ownPace');
    await expect(page.locator('#ownPace')).toHaveAttribute('aria-pressed', 'true');
    expect(await app(page, (a) => [a.practice.mode, a.practice.feel(), a.practice.settings.ownPace])).toEqual(['along', 'wait', true]);
    await switchTo(page, 'listen');
    await expect(page.locator('#ownPace')).toBeHidden();
  });

  test('a piece last left in Learn the Notes opens in Play Along at my own pace', async ({ page }) => {
    await openPiece(page);
    const id = await page.evaluate(() => location.hash.split('/').pop());
    await page.evaluate(`window.__pianomg.library.saveSettings(${JSON.stringify(id)}, { practice: 'wait', ownPace: false })`);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(`location.hash = '#/play/${id}'`);
    await expect.poll(() => app(page, (a) => a.practice.settings && [a.practice.mode, a.practice.settings.ownPace]), { timeout: 15_000 }).toEqual(['along', true]);
  });
});

test.describe('loops', () => {
  test('Loop opens its bars, and the loop goes round those bars', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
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

  test('in Copy Me, Loop chooses bars to copy in one go, then back to learning', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Copy Me');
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

test.describe('the scrolling marker band', () => {
  for (const piece of ['marker-test.musicxml', 'regression-tune.musicxml'])
  test(`is wide enough that every note is comfortably inside it when due (${piece})`, async ({ page }) => {
    {
      await openPiece(page, piece);
      await openExercise(page, 'Listen');
      await app(page, (a) => a.practice.player.clearLoop());
      await page.getByRole('button', { name: 'Scrolling music' }).click();
      await page.waitForTimeout(1000);
      const outside = await page.evaluate(async () => {
        const p = (window as any).__pianomg.practice;
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const wrong: string[] = [];
        for (const n of p.score.notes) {
          p.player.seek(n.start);
          await frame();
          const head = p.sheet['noteheadsAt'](n.start, n.pitch.midi)[0]?.getBoundingClientRect();
          if (!head) continue;
          const band = document.querySelector('.pianomg-play-line')!.getBoundingClientRect();
          // The whole notehead inside the band, clear of its fading edges.
          const room = Math.min(head.left - band.left, band.right - head.right);
          if (room < band.width * 0.12) wrong.push(`${n.pitch.name} at ${n.start}: ${Math.round(room)} px of ${Math.round(band.width)}`);
        }
        return wrong;
      });
      expect(outside, piece).toEqual([]);
    }
  });
});

test.describe('the page layout\'s marker band', () => {
  test('moves along each line, and every note is inside it when due', async ({ page }) => {
    await openPiece(page, 'marker-test.musicxml');
    await openExercise(page, 'Listen');
    await app(page, (a) => a.practice.player.clearLoop());
    const outside = await page.evaluate(async () => {
      const p = (window as any).__pianomg.practice;
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const wrong: string[] = [];
      for (const n of p.score.notes) {
        p.player.seek(n.start);
        await frame();
        const head = p.sheet['noteheadsAt'](n.start, n.pitch.midi)[0]?.getBoundingClientRect();
        const band = document.querySelector('.pianomg-play-line')?.getBoundingClientRect();
        if (!head || !band) { wrong.push(`${n.pitch.name} at ${n.start}: no band or note`); continue; }
        const across = Math.min(head.left - band.left, band.right - head.right);
        const down = Math.min(head.top - band.top, band.bottom - head.bottom);
        if (across < band.width * 0.12 || down < 0) wrong.push(`${n.pitch.name} at ${n.start}: ${Math.round(across)} px across, ${Math.round(down)} px down`);
      }
      return wrong;
    });
    expect(outside).toEqual([]);
  });
});

test.describe('the sounding note lights up', () => {
  test('each note glows from when it is due until it ends; a beam with its last note', async ({ page }) => {
    await openPiece(page, 'marker-test.musicxml');
    await openExercise(page, 'Listen');
    await app(page, (a) => a.practice.player.clearLoop());
    const at = (beat: number) =>
      page.evaluate(async (b) => {
        const p = (window as any).__pianomg.practice;
        p.player.seek(b);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const glows = (el: Element | undefined) => !!el && ((el as HTMLElement).style.filter ?? '').includes('drop-shadow');
        const head = (beat: number, midi: number) => p.sheet['noteheadsAt'](beat, midi)[0];
        const beam = document.querySelector('.pianomg-beam-copy') as HTMLElement | null;
        // Bar 4's quavers start at beat 12.5 (D5 74, E5 76 ... ); the left hand's whole note G3 (55) under them.
        return { d5: glows(head(12.5, 74)), e5: glows(head(13, 76)), g3: glows(head(12.5, 55)), beam: beam ? beam.style.opacity === '1' : null };
      }, beat);
    expect(await at(12.6)).toMatchObject({ d5: true, e5: false, g3: true });
    // Each glows in its hand's colour: the right hand orange, the left blue.
    const glows = await page.evaluate(() => {
      const p = (window as any).__pianomg.practice;
      const f = (beat: number, midi: number) => (p.sheet['noteheadsAt'](beat, midi)[0] as HTMLElement).style.filter;
      return { right: f(12.5, 74), left: f(12.5, 55), rh: p.sheet.currentOptions.colors.rightHand, lh: p.sheet.currentOptions.colors.leftHand };
    });
    expect(glows.right).toContain(glows.rh);
    expect(glows.left).toContain(glows.lh);
    expect(await at(13.1)).toMatchObject({ d5: false, e5: true, g3: true });
    // The first beam (four quavers) lights only with its fourth.
    const fourth = await at(14.1);
    expect(fourth.beam).toBe(true);
  });
});

test.describe('one layout for every exercise', () => {
  test('Done keeps the bars chosen, as Loop these bars does', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
    await page.click('#loopToggle');
    await page.selectOption('#loopFromBar', { value: '2' });
    await page.selectOption('#loopToBar', { value: '3' });
    await page.click('#loopDone');
    await expect(page.locator('#loopSheet')).toBeHidden();
    const loop = await app(page, (a) => a.practice.player.loop);
    expect(loop).not.toBeNull();
    expect(loop.start).toBe(await app(page, (a) => a.practice.score.measures[2].start));
  });

  test('Copy Me: a section picked is learnt two bars at a time, said plainly', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Copy Me');
    await page.click('#loopToggle');
    const first = page.locator('#loopSections button').first();
    await expect(first).toContainText('two bars at a time');
    await first.click();
    await expect(page.locator('#loopSheet')).toBeHidden();
    await expect(page.locator('#feedback')).toContainText('two bars at a time');
  });

  test('the start card says the real bars and its rows change the settings', async ({ page }) => {
    await openPiece(page);
    await page.locator('#ppCards li', { hasText: 'Copy Me' }).first().locator('button').first().click();
    await expect(page.locator('#introRows')).toBeVisible();
    const chunk = await app(page, (a) => [a.practice.score.measures[a.practice.coach.chunk.from].number, a.practice.score.measures[a.practice.coach.chunk.to].number]);
    await expect(page.locator('#introLine')).toContainText(`I’ll play bars ${chunk[0]}–${chunk[1]}`);
    await expect(page.locator('#introBars')).toContainText(`Bars ${chunk[0]}–${chunk[1]}`);
    await expect(page.locator('#introOwnLabel')).toHaveText('Wait for Me');
    // Speed changed on the card is Copy Me's speed.
    const before = await app(page, (a) => a.practice.coach.speed);
    await page.click('#introSlower');
    expect(await app(page, (a) => a.practice.coach.speed)).toBeCloseTo(before - 0.1, 5);
    await expect(page.locator('#introSpeed')).toHaveText(`${Math.round((before - 0.1) * 100)}%`);
    // A hand taken off on the card is taken off the exercise.
    await page.click('#introLeft');
    expect(await app(page, (a) => a.practice.settings.youPlay)).toBe('right');
    await expect(page.locator('#introLeft')).toHaveAttribute('aria-pressed', 'false');
    // Wait for Me changed on the card is the same setting as on the strip.
    const wait = await app(page, (a) => a.practice.prefs.waitInCopy);
    await page.click('#introOwn');
    await expect.poll(() => app(page, (a) => a.practice.prefs.waitInCopy)).toBe(!wait);
    await expect(page.locator('#introOwn')).toHaveText(!wait ? 'On' : 'Off');
    await page.click('#introClose');
    await expect(page.locator('#waitForMe')).toHaveAttribute('aria-pressed', String(!wait));
  });

  test('Loop sits in the same place in all three, off in Listen and Play Along and on in Copy Me', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Listen');
    const where: Record<string, [string, number]> = {};
    for (const [name, mode] of [['Listen', 'listen'], ['Play Along', 'along'], ['Copy Me', 'copy']] as const) {
      await switchTo(page, mode);
      const order = await page.evaluate(() => [...document.querySelectorAll('.handsStrip .hands, .handsStrip .speeds, #loopToggle')].filter((e) => (e as HTMLElement).offsetParent).map((e) => e.id || (e.classList.contains('hands') ? 'hands' : 'speeds')));
      expect(order, name).toEqual(['hands', 'speeds', 'loopToggle']);
      await expect(page.locator('.handsStrip .speeds'), name).toBeVisible();
      where[name] = [(await page.locator('#loopToggle').getAttribute('aria-pressed')) ?? '', 0];
    }
    expect(where['Listen']![0]).toBe('false');
    expect(where['Play Along']![0]).toBe('false');
    expect(where['Copy Me']![0]).toBe('true');
  });
});

test.describe('buttons and keys', () => {
  test('middle C presses Play', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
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
    await openExercise(page, 'Play Along');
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

test.describe('Show Me and Perform are Play Along runs', () => {
  test('"I’ve already started" plays along At My Own Pace, marked as it goes', async ({ page }) => {
    await openPiece(page);
    await page.locator('#ppStyleAsk button[data-style=traditional]').click();
    await page.locator('#ppStartedAsk button[data-started=bit]').click();
    await page.locator('#ppCarry').click();
    await expect(page.locator('#introName')).toHaveText(/Play Along/);
    await page.click('#introClose');
    expect(await app(page, (a) => [a.practice.mode, a.practice.settings.ownPace, a.practice.player.speed, !!a.practice.showMe])).toEqual(['along', true, 0.8, true]);
    await page.click('#playButton');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // At My Own Pace: the music waits at the first note due (whichever hands the run is for). Play it.
    await expect.poll(() => app(page, (a) => a.practice.player.waiting), { timeout: 30_000 }).toBe(true);
    await app(page, (a) => {
      const scorer = a.practice.scorer;
      const due = scorer.due(0);
      for (const n of scorer.expected.filter((e: { start: number; id: string }) => Math.abs(e.start - due.beat) < 1e-6 && !scorer.matched.has(e.id)))
        a.practice.heard({ type: 'on', midi: n.pitch.midi, velocity: 80, time: performance.now() / 1000 });
    });
    // Marked on the music as it goes, as in any Play Along run.
    await expect.poll(() => app(page, (a) => a.practice.sheet.marked.length)).toBeGreaterThan(0);
    await page.click('#showMeStop');
    await expect(page.locator('#reportSheet')).toBeVisible();
  });
});

test.describe('Copy Me turns', () => {
  test("the marker moves into the pupil's copy of the bars when it's their turn, counted by the player", async ({ page }) => {
    await openPiece(page, 'minuet-endings.musicxml');
    await openExercise(page, 'Copy Me');
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    expect(await app(page, (a) => a.practice.sheet.round)).toBe(0);
    // PianOMG's turn goes round into the pupil's: the player counts it, and the sheet follows.
    await expect.poll(() => app(page, (a) => a.practice.player.heardRound), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect.poll(() => app(page, (a) => a.practice.sheet.round)).toBe(1);
    // Once the music reaches the pupil's first note (after the lead-in bar), the marker is on their copy.
    await expect
      .poll(() => app(page, (a) => { const s = a.practice.sheet; return (s.map[s.current]?.beat ?? 0) >= (s.drawn[s.roundStarts[1] ?? 0]?.start ?? Infinity); }), { timeout: 15_000 })
      .toBe(true);
    expect(await app(page, (a) => a.practice.sheet.round)).toBe(1);
    await page.click('#playButton');
  });
});

test.describe('a wobbling sound delay (Bluetooth on Android)', () => {
  test('Copy Me: the marker stays in its round, not leaping from copy to copy', async ({ page }) => {
    await openPiece(page, 'minuet-endings.musicxml');
    await openExercise(page, 'Copy Me');
    // The delay the place marker follows, wobbling from frame to frame as some tablets report it.
    await page.evaluate(() => Object.defineProperty((window as any).__pianomg.audio, 'soundDelay', { get: () => 0.15 + Math.random() * 0.08 }));
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    const rounds = new Set<number>();
    for (let i = 0; i < 25; i++) {
      rounds.add(await app(page, (a) => a.practice.sheet.round));
      await page.waitForTimeout(100);
    }
    expect([...rounds]).toEqual([0]);
    await page.click('#playButton');
  });

  test('the delay the tablet reports is held steady', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
    await page.click('#playButton');
    const seen = await page.evaluate(async () => {
      const au = (window as any).__pianomg.audio;
      au.soundDelaySet = null;
      Object.defineProperty(au.ctx, 'outputLatency', { configurable: true, get: () => 0.15 + Math.random() * 0.025 });
      const out = new Set<number>();
      for (let i = 0; i < 50; i++) out.add(au.soundDelay);
      Object.defineProperty(au.ctx, 'outputLatency', { get: () => 0.3 });
      return [out.size, au.soundDelay];
    });
    // One figure while it wobbles; a real change (headphones on) still comes through.
    expect(seen).toEqual([1, 0.3]);
  });
});

test.describe('one timing check', () => {
  test('Start lines up the sound (then the piano, when there is one), and says where things stand', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => (location.hash = '#/settings'));
    await page.locator('#listeningSetting button[data-value=keys]').click();
    await page.evaluate(() => ((document.getElementById('advanced') as HTMLDetailsElement).open = true));
    await expect(page.locator('#timingSummary')).toContainText('Sound: not lined up yet');
    await page.click('#timingStart');
    await expect(page.locator('#syncSheet')).toBeVisible();
    await page.click('#syncLater');
    await page.click('#syncSave');
    // Screen keys have no delay of their own to check: lined up is all there is.
    await expect(page.locator('#timingResult')).toHaveText('Done.');
    await expect(page.locator('#timingSummary')).toContainText(/Sound: lined up, \d+ ms late/);
    await expect(page.locator('#checkTiming')).toBeHidden();
  });

  test('KeyQuest uses PianOMG’s timing, and sends pupils to its check', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'piano', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await page.locator('#toSettings').click();
    await expect(page.locator('#timingInPianomg')).toBeVisible();
    await expect(page.locator('#timingCheck')).toBeHidden();
    await expect(page.locator('#timingStatus')).toContainText('Checked in PianOMG: 210 ms late');
  });
});

test.describe("KeyQuest's painted art", () => {
  test('the village picture loads, and a place on it opens its place, with its picture and teacher', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    const map = page.locator('.villagemap');
    await expect(map).toBeVisible();
    // The village picture loaded; the Mill, not built yet, can't be tapped.
    await expect.poll(() => map.locator('img.ground').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(map.locator('.spot')).toHaveCount(9);
    await expect(map.locator('[data-opens=toMill]')).toHaveCount(0);
    // The old name is gone: the Tavern plays with the village band.
    await expect(page.locator('body')).not.toContainText('Travers');
    await map.locator('[data-opens=toTavern]').click();
    await expect(page.locator('#tavernScreen h2')).toHaveText('The Tavern');
    await expect(page.locator('#tavernScreen')).not.toContainText('Travers');
    await page.locator('#tavernScreen .back').click();
    await expect(map.locator('[data-opens=toForge]')).toHaveCount(1);
    await expect(map.locator('[data-opens=toTower]')).toHaveCount(1);
    await expect(map.locator('[data-opens=toYard]')).toHaveCount(1);
    await expect(map.locator('[data-opens=toMine]')).toHaveCount(1);
    await expect(map.locator('[data-opens=toObservatory]')).toHaveCount(0);
    await map.locator('[data-opens=toForge]').click();
    await expect(page.locator('#forgeScreen')).toBeVisible();
    await expect(page.locator('#forgeScreen .placebanner img')).toBeVisible();
    await expect.poll(() => page.locator('#forgerHall .face img').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  });
});

test.describe("KeyQuest's Golem Yard", () => {
  test('the drum falls silent and the golem keeps marching on the pupil\'s beat; stones go into the wall', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { rhythm(): number[]; play(m: number, t?: number): void; yardAt(stage: number, tempo: number): void };
    await expect(page.locator('#yardSummary')).toContainText('stone golem');
    // Stage 5 at the top tempo, so the round is short: two bars with the drum silent.
    await page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.yardAt(5, 100));
    await page.click('#toYard');
    await expect(page.locator('#yardAbout')).toContainText('Stage 5 of 6');
    await expect(page.locator('#yardGoal')).toContainText('falls silent for a bar');
    await page.click('#startYard');
    await expect.poll(() => page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.rhythm().length), { timeout: 10_000 }).toBeGreaterThan(0);
    const due: number[] = await page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.rhythm());
    // Every note exactly on its beat, the silent bars included.
    for (const t of due) {
      await page.waitForFunction((at) => performance.now() / 1000 >= at - 0.05, t, { timeout: 20_000 });
      await page.evaluate((at) => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.play(60, at), t);
    }
    await expect(page.locator('#yardDoneScreen')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#yardStars')).toHaveAttribute('aria-label', '3 of 3 stars');
    await expect(page.locator('#yardLines')).toContainText('When the drum fell silent, you kept the beat steady.');
    await expect(page.locator('#yardLines')).toContainText(`The wall: ${due.length} stones`);
    await expect(page.locator('#yardLines')).toContainText('On to stage 6: longer silences!');
  });
});

test.describe("KeyQuest's orders in a key", () => {
  test("the Glacier Guard's order: their mark (the key signature) is drawn and explained once, every F is F♯, and the order pays", async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { asking(): { midis: number[]; noteIndex: number } | null; play(m: number, t?: number): void; forgeAt(b: string, m: string): void; keyOrder(k: number): void };
    const hooks = 'keyquestTest';
    await page.evaluate((h) => (globalThis as unknown as Record<string, Hooks>)[h]!.forgeAt('beltknife', 'copper'), hooks);
    await page.reload();
    await page.evaluate((h) => (globalThis as unknown as Record<string, Hooks>)[h]!.keyOrder(1), hooks);
    // The first order from a patron explains their mark; nothing names a key.
    await expect(page.locator('#takeKeyOrder')).toContainText('An order: The Glacier Guard');
    await expect(page.locator('#takeKeyOrder')).toContainText('Their smiths strike every F sharp');
    await expect(page.locator('#itemScreen')).not.toContainText('major');
    await page.click('#takeKeyOrder');
    await expect(page.locator('#startForge')).toHaveText('Forge it for the Glacier Guard');
    await page.click('#startForge');
    await expect(page.locator('#drillScreen')).toBeVisible();
    // The key signature: one sharp on each stave, and no sign by the notes it covers.
    await expect.poll(() => page.locator('#stave svg .vf-keysignature').count(), { timeout: 10_000 }).toBe(2);
    for (let n = 0; n < 200; n++) {
      const a = await page.evaluate((h) => (globalThis as unknown as Record<string, Hooks>)[h]!.asking(), hooks);
      if (!a) {
        if (await page.locator('#forgedScreen').isVisible()) break;
        await page.waitForTimeout(100);
        continue;
      }
      const midi = a.midis[a.noteIndex]!;
      // Bass F, a landmark in copper, is asked as F♯ in G major: never F.
      expect(midi % 12).not.toBe(5);
      await page.evaluate(([h, m]) => (globalThis as unknown as Record<string, Hooks>)[h as string]!.play(m as number), [hooks, midi]);
      await page.waitForTimeout(150);
    }
    await expect(page.locator('#forgedScreen')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#forgedLines')).toContainText('The Glacier Guard paid');
    // Met now: the next order from them is just who it's for.
    await page.evaluate((h) => (globalThis as unknown as Record<string, Hooks>)[h]!.keyOrder(1), hooks);
    await expect(page.locator('#takeKeyOrder')).not.toContainText('strike');
  });
});

test.describe('KeyQuest in a key: Key Dash and Defend the Village', () => {
  test('lands known from the Forge add Key Dash routes and raiders in later waves, never a choice of key', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { asking(): { midis: number[]; noteIndex: number } | null; play(m: number, t?: number): void; keysAt(n: number): void; wavesAt(r: string, n: number): void };
    const kq = 'keyquestTest';
    await page.click('#toDash');
    await expect(page.locator('#dashLevels button')).toHaveCount(7);
    await page.evaluate((h) => {
      const t = (globalThis as unknown as Record<string, Hooks>)[h]!;
      t.keysAt(0);
      t.wavesAt('landmarks', 2);
    }, kq);
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await page.click('#toDash');
    await expect(page.locator('#dashLevels button')).toHaveCount(9);
    await expect(page.locator('#dashScreen')).not.toContainText('major');
    await page.locator('#dashLevels button', { hasText: 'The Fen Causeway' }).click();
    await page.click('#startDash');
    await expect.poll(() => page.locator('#drillScreen svg .vf-keysignature').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    for (let n = 0; n < 300; n++) {
      if (await page.locator('#dashDoneScreen').isVisible()) break;
      const a = await page.evaluate((h) => (globalThis as unknown as Record<string, Hooks>)[h]!.asking(), kq);
      if (!a) {
        await page.waitForTimeout(100);
        continue;
      }
      const midi = a.midis[a.noteIndex]!;
      // The Fens write every B flat.
      expect(midi % 12).not.toBe(11);
      await page.evaluate(([h, m]) => (globalThis as unknown as Record<string, Hooks>)[h as string]!.play(m as number), [kq, midi]);
      await page.waitForTimeout(120);
    }
    await expect(page.locator('#dashDoneScreen')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#dashTitle')).toHaveText('Key Dash: The Fen Causeway');
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await page.click('#toDash');
    await expect(page.locator('#dashLevels button', { hasText: 'The Fen Causeway' })).toContainText('best');
    await expect(page.locator('#dashLevels button', { hasText: 'Middle of the keyboard' })).toContainText('Not dashed yet');
    // Defend the Village: wave 3 past the green comes from Glacierholm, with its mark by the tower.
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await page.click('#toDefend');
    await page.locator('#roads button', { hasText: 'near fields' }).click();
    await expect(page.locator('#siegeScreen')).not.toContainText('major');
    await expect(page.locator('#waveNumber')).toHaveText('3');
    await expect(page.locator('#waveAbout')).toContainText('Glacierholm ogres!');
    await page.click('#startSiege');
    await expect(page.locator('.keysig text')).toHaveCount(2);
  });
});

test.describe("KeyQuest's Market and hero", () => {
  test('gold buys clothes and trinkets, which the hero wears; earned things are not for sale', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await expect(page.locator('#gearSummary')).toContainText("In a villager's tunic.");
    await page.evaluate(() => (globalThis as unknown as { keyquestTest: { goldAt(n: number): void } }).keyquestTest.goldAt(150));
    await page.locator('.villagemap [data-opens=toMarket]').click();
    await expect(page.locator('#marketPurse')).toContainText('You have 150 gold');
    await expect(page.locator('[data-ware=ranger]')).toHaveText('50 more gold');
    await expect(page.locator('[data-ware=ranger]')).toBeDisabled();
    await expect(page.locator('[data-ware=mage]')).toHaveCount(0);
    await expect(page.locator('#tailor')).toContainText('Earned by becoming an Initiate');
    await page.locator('[data-ware=traveller]').click();
    await expect(page.locator('#marketPurse')).toContainText('You have 70 gold');
    await expect(page.locator('[data-ware=traveller]')).toHaveText('Wearing');
    await page.locator('[data-ware=satchel]').click();
    await expect(page.locator('[data-ware=satchel]')).toHaveText('Take off');
    await page.locator('#marketScreen .back').click();
    await expect(page.locator('#gearSummary')).toContainText("In a traveller's cloak.");
    await page.click('#toGear');
    await expect(page.locator('#hero figcaption')).toHaveText("Traveller's cloak");
    await expect(page.locator('#hero .slot', { hasText: 'Bag' })).toContainText('Satchel');
    // The hero is drawn from layers; the mirror changes how they look, and it's kept.
    await expect(page.locator('#hero canvas.doll')).toHaveCount(1);
    await page.click('#toMirror');
    // Tabs for each part, a picture for every choice, and the colours that go with it.
    await page.locator('#mirrorControls .swatches[aria-label=Skin] button').nth(6).click();
    await page.click('[data-tab=hair]');
    await expect(page.locator('.tiles .tile')).toHaveCount(80);
    await expect(page.locator('.tiles .tile canvas').first()).toBeVisible();
    await page.locator('.tiles .tile').nth(5).click();
    await expect(page.locator('.tiles .tile').nth(5)).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-tab=top]');
    await page.locator('#mirrorControls .swatches[aria-label=Colour] button').nth(9).click();
    await page.click('#mirrorDone');
    await expect(page.locator('#hero figcaption')).toHaveText("Traveller's cloak");
    const look = await page.evaluate(() => JSON.parse(localStorage.getItem('keyquest-save') ?? 'null'));
    expect(JSON.stringify(look)).toMatch(/"hair":"hair\d+-\d+"/);
    expect(JSON.stringify(look)).not.toContain('"hair":"hair14-3"');
    expect(JSON.stringify(look)).toMatch(/"topColour":"#[0-9a-f]{6}"/);
  });
  test('a new hero starts at the mirror, then enters the village', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html'));
    await expect(page.locator('#mirrorWelcome')).toBeVisible();
    await expect(page.locator('#mirrorDone')).toHaveText('Into the village');
    await page.click('#mirrorSurprise');
    await page.click('#mirrorDone');
    await expect(page.locator('#homeScreen')).toBeVisible();
    // Once made, the hero goes straight to the village.
    await page.reload();
    await expect(page.locator('#homeScreen')).toBeVisible();
  });
});

test.describe("KeyQuest's patrons' gifts", () => {
  test('work in a key brings its patron’s gifts, worn at the mirror; the pupil can seek a patron’s work', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { keysAt(n: number): void; keyWorkAt(k: number, n: number): void };
    await page.evaluate(() => {
      const t = (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest;
      t.keysAt(0);
      t.keyWorkAt(1, 15);
    });
    await page.click('#toGear');
    await page.click('#toMirror');
    // Fifteen pieces of work in Glacierholm's mark: cap, cloak, mask, helm and breastplate.
    await expect(page.locator('#mirrorControls .pick', { hasText: 'Head' })).toContainText('None');
    await page.click('[data-pick=gift-head-next]');
    await expect(page.locator('#mirrorControls .pick', { hasText: 'Head' })).toContainText('Glacierholm fur cap');
    await page.click('[data-pick=gift-chest-next]');
    await expect(page.locator('#mirrorControls .pick', { hasText: 'Body' })).toContainText('Glacierholm breastplate');
    await expect(page.locator('#mirrorControls .pick', { hasText: 'Arms' })).toHaveCount(0);
    await page.click('#mirrorDone');
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('keyquest-save') ?? 'null'));
    expect(save.players[0].gifts.worn).toEqual({ head: '1:0', chest: '1:4' });
    // Defend the Village: the pupil can call out a land's raiders on the roads, for any wave.
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    await page.click('#toDefend');
    await page.locator('#roads button', { hasText: 'near fields' }).click();
    await expect(page.locator('#waveNumber')).toHaveText('1');
    await expect(page.locator('#waveAbout')).not.toContainText('ogres!');
    await page.click('[data-clan="-1"]');
    await expect(page.locator('#waveAbout')).toContainText('Fen ogres!');
  });
});

test.describe("KeyQuest's armour", () => {
  test('forged pieces are worn a piece in each place, mixed across sets, and their defence adds up', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { rackAt(p: Array<[string, string, number]>): void };
    await page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.rackAt([['gauntlets', 'mildsteel', 8], ['chainshirt', 'bronze', 5], ['hauberk', 'bronze', 6]]));
    await page.click('#toGear');
    await page.click('[data-wear=gauntlets]');
    await page.click('[data-wear=chainshirt]');
    await expect(page.locator('#hero .slot', { hasText: 'Armour' })).toContainText('Defence 13');
    // The hauberk goes on the body instead of the chain shirt.
    await page.click('[data-wear=hauberk]');
    await expect(page.locator('[data-wear=chainshirt]')).toHaveText('Wear');
    await expect(page.locator('#hero .slot', { hasText: 'Armour' })).toContainText('Defence 14');
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('keyquest-save') ?? 'null'));
    expect(save.players[0].armour).toEqual({ arms: 'gauntlets', body: 'hauberk' });
  });
});

test.describe("KeyQuest's Mine Rails", () => {
  test('the cart never waits: every note is the pupil\'s, the lantern hides the track ahead, and a slip is counted with the recovery', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Hooks = { mine(): Array<{ midi: number; due: number }>; play(m: number, t?: number): void; mineAt(seam: string, hand: string, stage: number, tempo: number): void };
    await page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.mineAt('valley', 'right', 3, 100));
    await page.click('#toMine');
    await page.locator('#seams button', { hasText: 'The silver seam' }).click();
    await expect(page.locator('#mineAbout')).toContainText('Stage 3 of 4');
    await expect(page.locator('#mineGoal')).toContainText('never stops');
    await page.click('#startMine');
    await expect.poll(() => page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.mine().length), { timeout: 10_000 }).toBeGreaterThan(8);
    // The lantern: the music past one bar ahead is dark.
    await expect(page.locator('#scoreStrip .fog')).toBeVisible();
    const due: Array<{ midi: number; due: number }> = await page.evaluate(() => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.mine());
    // Every note on its beat (as heard, allowing for the 210 ms the device is late), but the third missed.
    for (const [i, n] of due.entries()) {
      await page.waitForFunction((at) => performance.now() / 1000 >= at + 0.2, n.due, { timeout: 30_000 });
      if (i !== 2) await page.evaluate(([m, at]) => (globalThis as unknown as { keyquestTest: Hooks }).keyquestTest.play(m, at), [n.midi, n.due + 0.21]);
    }
    await expect(page.locator('#mineDoneScreen')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#mineLines')).toContainText(`${due.length - 1} of ${due.length} notes right, 1 missed.`);
    await expect(page.locator('#mineLines')).toContainText('straight back on the next note');
    await expect(page.locator('#mineLines')).toContainText('The cart brought up');
  });
});

test.describe('hits shown everywhere', () => {
  test('the falling notes are marked as on the sheet music, even with the sheet music hidden', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
    await page.click('button.show[data-part=falling]');
    await page.click('#foldSheet');
    await app(page, (a) => a.practice.player.setSpeed(0.6));
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    // Play every note as it's heard, for a few seconds.
    const end = Date.now() + 6000;
    while (Date.now() < end) {
      await app(page, (a) => {
        const p = a.practice.player, sc = a.practice.scorer;
        for (const n of sc.expected) {
          if (sc.matched.has(n.id) || n.start > p.heardPosition + 0.02 || n.start < p.heardPosition - 0.3) continue;
          a.practice.heard({ type: 'on', midi: n.pitch.midi, velocity: 80, time: performance.now() / 1000 });
        }
      });
      await page.waitForTimeout(15);
    }
    const marks: string[] = await app(page, (a) => [...a.practice.noteMarks.values()]);
    expect(marks.length).toBeGreaterThan(3);
    expect(marks.every((m) => m === 'perfect' || m === 'hit' || m === 'close')).toBe(true);
    await page.click('#playButton');
  });
});

test.describe('holding notes for their length', () => {
  test('a long note let go too soon on a digital piano is said, shown on the falling notes, and counted', async ({ page }) => {
    await openPiece(page);
    await openExercise(page, 'Play Along');
    await page.click('#tickLeft');
    await page.click('button.show[data-part=falling]');
    await app(page, (a) => a.practice.player.setSpeed(1));
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    // As a digital piano would: each note on time; the tied C5 (beats 10 to 14) let go after one beat.
    const end = Date.now() + 9000;
    let letGo = false;
    while (Date.now() < end && !letGo) {
      letGo = await app(page, (a) => {
        const p = a.practice.player, sc = a.practice.scorer;
        const t = performance.now() / 1000;
        for (const n of sc.expected) {
          if (sc.matched.has(n.id) || n.start > p.heardPosition + 0.02 || n.start < p.heardPosition - 0.3) continue;
          a.practice.heard({ type: 'on', midi: n.pitch.midi, velocity: 80, time: t, source: 'midi' });
          if (n.duration < 1.5) a.practice.heard({ type: 'off', midi: n.pitch.midi, velocity: 0, time: t + 0.2, source: 'midi' });
        }
        if (p.heardPosition >= 11) {
          a.practice.heard({ type: 'off', midi: 72, velocity: 0, time: t, source: 'midi' });
          return true;
        }
        return false;
      });
      await page.waitForTimeout(15);
    }
    expect(letGo).toBe(true);
    const c5 = await app(page, (a) => a.practice.scorer.results.find((r: { midi: number; hold?: unknown }) => r.midi === 72 && r.hold)?.hold);
    expect(c5).toMatchObject({ verdict: 'cut' });
    await expect(page.locator('#feedback')).toHaveText('Hold that one a little longer');
    expect(await app(page, (a) => [...a.practice.rollHolds().values()].some((h: { verdict?: string }) => h.verdict === 'cut'))).toBe(true);
    await page.click('#playButton');
  });
});

test.describe('gold', () => {
  test('a section played flawlessly at full speed gets its gold mark; perfect notes give off a gold cloud', async ({ page }) => {
    test.setTimeout(120_000);
    await openPiece(page);
    await openExercise(page, 'Play Along');
    await app(page, (a) => { a.practice.player.setSpeed(1); a.practice.player.clearLoop(); });
    await page.click('#playButton');
    await expect.poll(() => app(page, (a) => a.practice.player.state), { timeout: 15_000 }).toBe('playing');
    let clouds = 0;
    const end = Date.now() + 40_000;
    while (Date.now() < end && !(await page.locator('#reportSheet').isVisible())) {
      clouds = Math.max(clouds, await app(page, (a) => {
        const p = a.practice.player, sc = a.practice.scorer;
        for (const n of sc.expected) {
          if (sc.matched.has(n.id) || n.start > p.heardPosition + 0.005 || n.start < p.heardPosition - 0.3) continue;
          a.practice.heard({ type: 'on', midi: n.pitch.midi, velocity: 80, time: performance.now() / 1000 });
        }
        return document.querySelectorAll('#sheet circle.pianomg-spark').length;
      }));
      await page.waitForTimeout(10);
    }
    expect(clouds).toBeGreaterThan(0);
    // Section 2 (bars 5 to 8, an empty bar among them) was played flawlessly.
    await expect(page.locator('#sectionStars .flawless')).toHaveCount(1);
    await expect(page.locator('#sectionStars li').nth(1)).toContainText('Flawless!');
  });
});

test.describe('coming back to pieces', () => {
  test('a piece with stars still to win, left a few days, is suggested on Your pieces', async ({ page }) => {
    await openPiece(page);
    const id = await page.evaluate(() => location.hash.split('/').pop());
    // A run four days ago that earned some of the stars.
    await page.evaluate(async (pieceId) => {
      const lib = (window as any).__pianomg.library;
      const bars = Array.from({ length: 8 }, (_, i) => ({ measureIndex: i, measureNumber: String(i + 1), score: i < 4 ? 96 : 60 }));
      const at = Date.now() - 4 * 24 * 60 * 60 * 1000;
      await lib.store.put('sessions', `old-${pieceId}`, { id: `old-${pieceId}`, pieceId, at, hands: 'both', mode: 'along', speed: 1, overall: 78, bars, loopBars: null, listening: 'keys', ...(lib.pupil ? { pupil: lib.pupil } : {}) });
    }, id);
    await page.evaluate(() => (location.hash = '#/settings'));
    await page.evaluate(() => (location.hash = '#/'));
    await expect(page.locator('#comeBack')).toBeVisible();
    await expect(page.locator('#comeBackList li')).toHaveCount(1);
    await expect(page.locator('#comeBackList li')).toContainText('Regression Tune');
    await expect(page.locator('#comeBackList li')).toContainText(/stars? to win · last played 4 days ago/);
    await page.locator('#comeBackList a').click();
    await expect(page).toHaveURL(new RegExp(`#/piece/${id}$`));
  });
});

test.describe("KeyQuest's Mage's Tower", () => {
  test('a spell learnt in rounds: slowly with the music waiting, then in time; a fizzle goes straight back in', async ({ page }) => {
    await page.goto(APP);
    await page.waitForFunction(() => !!(window as unknown as { __pianomg?: unknown }).__pianomg);
    await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Tom' }], current: 'p1', input: 'keys', timing: { seconds: 0, checked: true } })));
    await page.goto(APP.replace('index.html?test', 'keyquest.html?test'));
    type Due = { midi: number; due: number | null };
    const spell = () => page.evaluate(() => (globalThis as unknown as { keyquestTest: { spell(): Due[] } }).keyquestTest.spell());
    const play = (midi: number) => page.evaluate((m) => (globalThis as unknown as { keyquestTest: { play(m: number): void } }).keyquestTest.play(m), midi);
    await page.click('#toTower');
    await expect(page.locator('#towerRank')).toContainText('Novice');
    await page.locator('#towerOffer button').click();
    // Round 1: the mage casts it, then it waits for each note. A wrong key first only stalls the wand.
    await expect.poll(async () => (await spell()).length, { timeout: 30_000 }).toBeGreaterThan(0);
    expect((await spell()).every((u) => u.due === null)).toBe(true);
    await play((await spell())[0]!.midi + 1);
    await expect(page.locator('#feedback')).toContainText('the wand stalls');
    const playThrough = async () => {
      for (let i = 0; i < 20; i++) {
        const up = await spell();
        if (!up.length) break;
        await play(up[0]!.midi);
        await page.waitForTimeout(60);
      }
      await expect(page.locator('#spellDoneScreen')).toBeVisible({ timeout: 10_000 });
    };
    await playThrough();
    await expect(page.locator('#spellDoneLines')).toContainText('1 after a wrong key');
    // A short spell needs every note right first time for "Great!": then the same round again, cleanly.
    if ((await page.locator('#spellDoneTitle').textContent()) === 'Nearly. Try that round again.') {
      await page.click('#spellNext');
      await expect.poll(async () => (await spell()).length, { timeout: 30_000 }).toBeGreaterThan(0);
      await playThrough();
    }
    await expect(page.locator('#spellDoneTitle')).toHaveText('Round passed! The spell glows brighter.');
    // Round 2: in time, each note on its beat.
    await page.click('#spellNext');
    await expect.poll(async () => (await spell()).some((u) => u.due !== null), { timeout: 30_000 }).toBe(true);
    await expect(page.locator('#progress')).toContainText('Round 2 of 5, at 65%');
    for (const u of await spell()) {
      await page.waitForFunction((d) => performance.now() / 1000 >= d, u.due! - 0.03, { timeout: 20_000 });
      await play(u.midi);
    }
    await expect(page.locator('#spellDoneTitle')).toHaveText('Round passed! The spell glows brighter.', { timeout: 10_000 });
    // Round 3: nothing played, so the ember catches up and the spell fizzles: straight back into the same round, no menu.
    await page.click('#spellNext');
    await expect.poll(async () => (await spell()).some((u) => u.due !== null), { timeout: 30_000 }).toBe(true);
    await expect(page.locator('#feedback')).toContainText('fizzled', { timeout: 15_000 });
    await expect(page.locator('#progress')).toContainText('Round 3 of 5', { timeout: 10_000 });
    await expect(page.locator('#drillScreen')).toBeVisible();
    await page.click('#stop');
    // Back at the tower: the spell is under way, charged two rounds of five.
    await expect(page.locator('#towerLearning .pips')).toHaveAttribute('aria-label', 'Charged 2 of 5');
  });
});
