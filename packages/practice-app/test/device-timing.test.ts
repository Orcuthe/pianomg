import { describe, expect, it } from 'vitest';
import { currentDevice, deviceKey, savedDevices, shouldOfferCheck, timingFor, type DeviceTimings } from '../src/device-timing.js';

const saved: DeviceTimings = {
  'piano:Roland FP-30X': { kind: 'piano', name: 'Roland FP-30X', seconds: 0.03, at: 1 },
  'mic:Phone microphone': { kind: 'mic', name: 'Phone microphone', seconds: 0.12, at: 2 },
};
const fallback = { piano: 0.01, mic: 0.09 };

describe('timing for each device', () => {
  it('knows which device is listened to', () => {
    expect(currentDevice('piano', ['Roland FP-30X', 'Yamaha P-45'], null)).toEqual({ kind: 'piano', name: 'Roland FP-30X' });
    expect(currentDevice('piano', [], null)).toBeNull();
    expect(currentDevice('mic', [], 'Phone microphone')).toEqual({ kind: 'mic', name: 'Phone microphone' });
    expect(currentDevice('keys', ['Roland FP-30X'], 'Phone microphone')).toBeNull();
  });

  it('uses a device’s own timing, or the last one measured for its kind', () => {
    expect(timingFor({ kind: 'piano', name: 'Roland FP-30X' }, saved, fallback)).toBe(0.03);
    expect(timingFor({ kind: 'piano', name: 'Yamaha P-45' }, saved, fallback)).toBe(0.01);
    expect(timingFor({ kind: 'mic', name: 'Headset' }, saved, fallback)).toBe(0.09);
  });

  it('offers a check once for each new device', () => {
    const yamaha = { kind: 'piano', name: 'Yamaha P-45' } as const;
    expect(shouldOfferCheck(yamaha, saved, [])).toBe(true);
    expect(shouldOfferCheck(yamaha, saved, [deviceKey(yamaha)])).toBe(false);
    expect(shouldOfferCheck({ kind: 'piano', name: 'Roland FP-30X' }, saved, [])).toBe(false);
    expect(shouldOfferCheck(null, saved, [])).toBe(false);
  });

  it('lists saved devices, pianos first', () => {
    expect(savedDevices(saved).map((d) => d.key)).toEqual(['piano:Roland FP-30X', 'mic:Phone microphone']);
  });
});

describe('timingFor and the sound delay', () => {
  const device = { kind: 'piano' as const, name: 'FP-10' };
  const saved = (soundDelay?: number) => ({ [deviceKey(device)]: { ...device, seconds: 0.08, at: 1, ...(soundDelay === undefined ? {} : { soundDelay }) } });
  it('keeps a check as it was while the sound delay is the same', () => {
    expect(timingFor(device, saved(0.05), { piano: 0, mic: 0 }, { now: 0.05, reported: 0.05 })).toBeCloseTo(0.08);
  });
  it('allows for a sound delay lined up since: the rest of the round trip is the piano', () => {
    expect(timingFor(device, saved(0.02), { piano: 0, mic: 0 }, { now: 0.06, reported: 0.02 })).toBeCloseTo(0.04);
    // An older check took off the delay the device reports.
    expect(timingFor(device, saved(), { piano: 0, mic: 0 }, { now: 0.06, reported: 0.02 })).toBeCloseTo(0.04);
    expect(timingFor(device, saved(0.0), { piano: 0, mic: 0 }, { now: 0.2, reported: 0 })).toBe(0);
  });
});

