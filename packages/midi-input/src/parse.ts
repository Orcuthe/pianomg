/** What a raw MIDI message means for a piano. Other messages give null. */
export type ParsedMessage =
  | { kind: 'note'; on: boolean; midi: number; velocity: number; channel: number }
  | { kind: 'pedal'; down: boolean; channel: number };

/**
 * Read one MIDI message. Handles note-on, note-off (including the common note-on with
 * velocity 0) and the sustain pedal (controller 64). Ignores everything else, such as clock ticks.
 */
export function parseMidiMessage(data: ArrayLike<number>): ParsedMessage | null {
  const status = data[0];
  if (status === undefined || data.length < 3) return null;
  const type = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  const a = data[1]! & 0x7f;
  const b = data[2]! & 0x7f;
  if (type === 0x90) return { kind: 'note', on: b > 0, midi: a, velocity: b / 127, channel };
  if (type === 0x80) return { kind: 'note', on: false, midi: a, velocity: 0, channel };
  if (type === 0xb0 && a === 64) return { kind: 'pedal', down: b >= 64, channel };
  return null;
}
