import type { Score } from '@pianomg/score-model';
import { PracticePlayer, type PlayerOptions } from './player.js';
import { MetronomeClick, PianoSampler, type PianoSamplerOptions } from './web-audio.js';

export * from './types.js';
export { PracticePlayer, MIN_SPEED, MAX_SPEED, type PlayerOptions } from './player.js';
export {
  PianoSampler,
  MetronomeClick,
  SALAMANDER_BASE_URL,
  SALAMANDER_SAMPLES,
  velocityToGain,
  type PianoSamplerOptions,
} from './web-audio.js';

export interface WebPlayerOptions extends Omit<PlayerOptions, 'clock' | 'instrument' | 'metronome'> {
  /** Reuse an AudioContext. One is created if not given. */
  context?: AudioContext;
  piano?: PianoSamplerOptions;
}

/**
 * Create a ready-to-use player in the browser (or an Android WebView):
 * an AudioContext, the sampled piano (loaded) and a metronome.
 *
 * Browsers only allow sound after a tap or click, so call this from one,
 * or call `context.resume()` from one before playing.
 */
export async function createWebPlayer(
  score: Score,
  options: WebPlayerOptions = {},
): Promise<{ player: PracticePlayer; context: AudioContext; piano: PianoSampler; metronome: MetronomeClick }> {
  const context = options.context ?? new AudioContext({ latencyHint: 'interactive' });
  const piano = new PianoSampler(context, options.piano);
  const metronome = new MetronomeClick(context);
  await piano.load();
  if (context.state === 'suspended') await context.resume().catch(() => undefined);
  const player = new PracticePlayer(score, { ...options, clock: context, instrument: piano, metronome });
  return { player, context, piano, metronome };
}
