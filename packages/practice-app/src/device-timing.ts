/**
 * Timing for each piano and microphone. Every input is a little late (a Bluetooth piano more than
 * one on a cable, a microphone more again), so the timing check's answer is kept for the device it
 * was measured with, and used again whenever that device is the one being listened to.
 */

export type TimedInput = 'piano' | 'mic';

/** What the timing check found for one device. */
export interface DeviceTiming {
  kind: TimedInput;
  /** The device's own name, such as "Roland FP-30X" or "Pixel 8 microphone". */
  name: string;
  /** How late its notes arrive, in seconds. */
  seconds: number;
  /** When it was checked (ms since 1970). */
  at: number;
}

/** Saved timings, keyed by `deviceKey`. */
export type DeviceTimings = Record<string, DeviceTiming>;

export interface TimingDevice {
  kind: TimedInput;
  name: string;
}

export const deviceKey = (device: TimingDevice): string => `${device.kind}:${device.name}`;

/** The device being listened to now, or null for none (screen keys, nothing connected). */
export function currentDevice(mode: string, pianos: readonly string[], micLabel: string | null): TimingDevice | null {
  if (mode === 'piano' && pianos[0]) return { kind: 'piano', name: pianos[0] };
  if (mode === 'mic' && micLabel) return { kind: 'mic', name: micLabel };
  return null;
}

/**
 * The delay to allow for with a device: its own, if it has been checked, otherwise the last one
 * measured for that kind of input (as the app did before it knew one device from another).
 */
export function timingFor(device: TimingDevice, saved: DeviceTimings, fallback: Record<TimedInput, number>): number {
  return saved[deviceKey(device)]?.seconds ?? fallback[device.kind];
}

/** Whether to offer the timing check: only for a device never checked, and only until "Not now". */
export function shouldOfferCheck(device: TimingDevice | null, saved: DeviceTimings, declined: readonly string[]): device is TimingDevice {
  if (!device) return false;
  const key = deviceKey(device);
  return !saved[key] && !declined.includes(key);
}

/** The devices with a saved timing, for Settings: pianos first, then by name. */
export function savedDevices(saved: DeviceTimings): Array<DeviceTiming & { key: string }> {
  return Object.entries(saved)
    .map(([key, t]) => ({ ...t, key }))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'piano' ? -1 : 1));
}
