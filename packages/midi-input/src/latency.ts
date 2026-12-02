/**
 * How late an input is, from a tap-along test: play clicks at known times, ask the learner to
 * press a key with each one, and pass both lists of times in seconds.
 *
 * Each tap is paired with the nearest click; the middle (median) delay is the answer, so a
 * missed or doubled tap doesn't spoil it. Returns null with fewer than `minPairs` usable taps.
 *
 * People tap a little early or late too, so this measures the whole chain: keyboard, cable,
 * Bluetooth, browser and the person. That is the delay to allow for when judging their timing.
 */
export function estimateLatency(
  clickTimes: readonly number[],
  tapTimes: readonly number[],
  options: { maxOffset?: number; minPairs?: number } = {},
): number | null {
  const maxOffset = options.maxOffset ?? 0.35;
  const minPairs = options.minPairs ?? 4;
  if (clickTimes.length === 0) return null;
  const clicks = [...clickTimes].sort((a, b) => a - b);
  const offsets: number[] = [];
  const used = new Set<number>();
  for (const tap of tapTimes) {
    let best = -1;
    let bestDistance = Infinity;
    clicks.forEach((click, i) => {
      const distance = Math.abs(tap - click);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    if (best < 0 || bestDistance > maxOffset || used.has(best)) continue;
    used.add(best);
    offsets.push(tap - clicks[best]!);
  }
  if (offsets.length < minPairs) return null;
  offsets.sort((a, b) => a - b);
  const mid = offsets.length >> 1;
  return offsets.length % 2 ? offsets[mid]! : (offsets[mid - 1]! + offsets[mid]!) / 2;
}
