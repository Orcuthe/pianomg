import { describe, expect, it } from 'vitest';
import type { PianoCheck } from '@pianomg/native-midi';
import { checkReport, diagnose, wantsKeyTest } from '../src/index.js';

const base: PianoCheck = {
  tablet: 'Woody’s tablet',
  maker: 'Amazon',
  model: 'KFTRWI',
  android: '11',
  app: 'KeyQuest',
  bluetoothOn: true,
  blocker: null,
  state: 'connected',
  problem: null,
  inBackground: false,
  piano: { address: 'AA:BB:CC:DD:EE:FF', name: 'FP-10' },
  holding: true,
  listed: true,
  link: 'connected',
  ports: 1,
  connectedSeconds: 120,
  bytes: 300,
  notes: 40,
  lastMessageSecondsAgo: 2,
  pairedInSettings: false,
  otherBluetoothMidi: 0,
};
const check = (over: Partial<PianoCheck>): PianoCheck => ({ ...base, ...over });

describe('the Bluetooth check', () => {
  it('works when linked and a key arrives', () => {
    expect(wantsKeyTest(base)).toBe(true);
    expect(diagnose(base, true)).toMatchObject({ verdict: 'working', ok: true });
  });

  it('is silent when linked but no key arrives', () => {
    expect(diagnose(base, false).verdict).toBe('silent');
  });

  it('catches "connected" when the link has really gone', () => {
    const c = check({ link: 'disconnected', listed: false, advertising: false });
    expect(wantsKeyTest(c)).toBe(false);
    const d = diagnose(c, null);
    expect(d.verdict).toBe('stale');
    expect(d.steps.join(' ')).toMatch(/another tablet/);
    expect(d.fixes[0]!.action).toBe('reconnect');
  });

  it('says when the piano is free, and when it is hidden (off or taken)', () => {
    const idle = { state: 'waiting' as const, holding: false, listed: false, link: 'disconnected' as const };
    expect(diagnose(check({ ...idle, advertising: true }), null).verdict).toBe('free');
    const gone = diagnose(check({ ...idle, advertising: false, pairedInSettings: true }), null);
    expect(gone.verdict).toBe('elsewhere');
    expect(gone.steps.join(' ')).toMatch(/Forget/);
  });

  it('spots another app on this tablet, Bluetooth off, and no piano chosen', () => {
    expect(diagnose(check({ state: 'off', holding: false }), null).verdict).toBe('otherApp');
    expect(diagnose(check({ bluetoothOn: false }), null).verdict).toBe('blocked');
    expect(diagnose(check({ piano: undefined }), null).verdict).toBe('none');
  });

  it('after letting go, says so and offers Connect', () => {
    const d = diagnose(check({ state: 'off', holding: false, listed: false, link: 'disconnected', released: true, advertising: true }), null);
    expect(d.headline).toMatch(/let go of FP-10/);
    expect(d.fixes[0]).toEqual({ action: 'reconnect', label: 'Connect' });
  });

  it('writes a report naming the tablet', () => {
    const text = checkReport(check({ link: 'disconnected', advertising: false }), null, new Date(2026, 11, 6, 10, 0));
    expect(text).toContain('Woody’s tablet');
    expect(text).toContain('Android says the link is: disconnected');
    expect(text).toContain('…EE:FF');
    expect(text).not.toContain('AA:BB');
  });
});
