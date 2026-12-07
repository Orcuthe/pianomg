import { StatsBook } from '@pianomg/drill-engine';
import { addPlayer, currentPlayer, emptySave, linkPupils, parseSave, pupilPlayers, type Player, type Pupil, type Save } from '@pianomg/keyquest-core';
import { insidePianomg, readShared, writeShared, type Shared } from '@pianomg/piano-connect';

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

/** PianOMG's input, as KeyQuest's. */
const FROM_PIANOMG: Record<Shared['input'], InputChoice> = { piano: 'midi', mic: 'mic', keys: 'screen', off: 'screen' };

export class Store {
  readonly save: Save;
  /**
   * Inside the PianOMG app: PianOMG's pupils and input. Players are then the pupils (added and
   * removed in PianOMG), and the input is chosen there. Null in the standalone KeyQuest app.
   */
  readonly pianomg: Shared | null;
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
    this.pianomg = insidePianomg() ? (readShared() ?? { pupils: [], current: null, input: 'keys' }) : null;
    if (this.pianomg) {
      linkPupils(this.save, this.pianomg.pupils, this.pianomg.current);
      this.device.input = FROM_PIANOMG[this.pianomg.input];
      write(SAVE_KEY, this.save);
    }
    this.loadStats();
  }

  /** The players to choose from: inside PianOMG, the pupils' players; otherwise all of them. */
  get players(): Player[] {
    return this.pianomg ? pupilPlayers(this.save, this.pianomg.pupils) : this.save.players;
  }

  get pupils(): Pupil[] {
    return this.pianomg?.pupils ?? [];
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
    // Inside PianOMG, whoever plays is who's practising when PianOMG opens again.
    const pupil = id ? this.save.players.find((p) => p.id === id)?.pupil : null;
    if (this.pianomg && pupil) {
      this.pianomg.current = pupil;
      writeShared(this.pianomg);
    }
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
