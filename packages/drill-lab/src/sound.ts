/**
 * A small synthesised piano for the screen and computer keys, so tapping a key sounds like one.
 * Built from a few oscillators, so it needs no sample files and works offline.
 *
 * Not used for a digital piano (it makes its own sound) or the microphone (the app's sound
 * would be heard as notes).
 */
export class KeySound {
  private context: AudioContext | null = null;
  private out: GainNode | null = null;
  private readonly held = new Map<number, { env: GainNode; oscs: OscillatorNode[] }>();

  /** Create the audio on the first key press: browsers only allow sound after a tap or key. */
  private ready(): AudioContext | null {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
      return this.context;
    }
    const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    const out = ctx.createGain();
    out.gain.value = 0.3;
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    this.context = ctx;
    this.out = out;
    return ctx;
  }

  press(midi: number, velocity = 0.7): void {
    const ctx = this.ready();
    if (!ctx || !this.out) return;
    this.release(midi);
    const t = ctx.currentTime;
    const f = 440 * 2 ** ((midi - 69) / 12);
    const level = 0.15 + 0.85 * velocity ** 1.5;
    const decay = 0.6 + 2.4 * (1 - (midi - 21) / 87); // low notes ring longer
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, f * 9), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 400), t + decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.setTargetAtTime(level * 0.25, t + 0.006, decay / 2.5);
    env.gain.setTargetAtTime(0, t + decay * 2, decay / 2);
    filter.connect(env).connect(this.out);
    const partials: Array<[number, number, OscillatorType]> = [[1, 1, 'triangle'], [2, 0.35, 'sine'], [3, 0.12, 'sine'], [4.01, 0.06, 'sine']];
    const oscs = partials.map(([mult, gain, type]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      g.gain.value = gain;
      o.connect(g).connect(filter);
      o.start(t);
      o.stop(t + decay * 4);
      return o;
    });
    oscs[0]!.onended = () => env.disconnect();
    this.held.set(midi, { env, oscs });
  }

  /** Let a key go: the note fades quickly, as on a piano without the pedal. */
  release(midi: number): void {
    const voice = this.held.get(midi);
    if (!voice || !this.context) return;
    this.held.delete(midi);
    const t = this.context.currentTime;
    voice.env.gain.cancelScheduledValues(t);
    voice.env.gain.setTargetAtTime(0, t, 0.08);
    for (const o of voice.oscs) {
      try {
        o.stop(t + 0.5);
      } catch {
        // Already stopped.
      }
    }
  }
}
