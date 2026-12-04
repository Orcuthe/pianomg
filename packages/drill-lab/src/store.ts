import { StatsBook } from '@pianomg/drill-engine';
import { addPlayer, currentPlayer, emptySave, parseSave, type Player, type Save } from '@pianomg/keyquest-core';

/**
 * What KeyQuest keeps on the device: the players and their progress (one save), and the device's
 * own settings, which belong to the tablet and piano rather than a player.
 */

export type InputChoice = 'screen' | 'midi' | 'mic';

export interface DeviceSettings {
  input: InputChoice;
  /** From the room check: how sudden a sound must be to count as a key, in this room. */
  roomThreshold?: number;
  /** With the microphone, the octave must be exact. */
  micStrict: boolean;
  /** From the timing check: how late each piano or microphone's notes arrive, in seconds, by device. */
  timings: Record<string, number>;
}

const SAVE_KEY = 'keyquest-save';
const DEVICE_KEY = 'keyquest-device';
/** The drill lab's store before players existed: its record goes to the first player added. */
const OLD_KEY = 'pianomg-drill-lab';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or full storage: everything still works, it just isn't remembered.
  }
}

export class Store {
  readonly save: Save;
  readonly device: DeviceSettings;
  /** The current player's note record, kept in step with `player.stats` by `persist()`. */
  stats: StatsBook = new StatsBook();
  private readonly oldRecord: unknown[];

  constructor() {
    this.save = parseSave(read(SAVE_KEY)) ?? emptySave();
    const old = (read(OLD_KEY) ?? {}) as { stats?: unknown; input?: InputChoice; roomThreshold?: number; micStrict?: boolean };
    this.oldRecord = this.save.players.length === 0 && Array.isArray(old.stats) ? old.stats : [];
    const device = (read(DEVICE_KEY) ?? {}) as Partial<DeviceSettings>;
    this.device = {
      input: device.input ?? old.input ?? 'screen',
      roomThreshold: device.roomThreshold ?? old.roomThreshold,
      micStrict: device.micStrict ?? old.micStrict ?? false,
      timings: device.timings && typeof device.timings === 'object' ? device.timings : {},
    };
    this.loadStats();
  }

  get player(): Player | null {
    return currentPlayer(this.save);
  }

  /** Add a player and make them current. The very first one inherits any record from before players existed. */
  addPlayer(name: string): Player {
    const first = this.save.players.length === 0;
    const player = addPlayer(this.save, name, Date.now(), first ? this.oldRecord : []);
    this.loadStats();
    this.persist();
    return player;
  }

  choose(id: string | null): void {
    this.persist();
    this.save.current = id;
    this.loadStats();
    this.persist();
  }

  remove(id: string): void {
    this.save.players = this.save.players.filter((p) => p.id !== id);
    if (this.save.current === id) this.save.current = null;
    this.loadStats();
    this.persist();
  }

  persist(): void {
    const player = this.player;
    if (player) player.stats = this.stats.toJSON();
    write(SAVE_KEY, this.save);
    write(DEVICE_KEY, this.device);
  }

  private loadStats(): void {
    this.stats = StatsBook.fromJSON(this.player?.stats ?? []);
  }
}
