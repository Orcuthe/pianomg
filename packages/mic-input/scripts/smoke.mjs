// Smoke test of the built package: render a short tune and check the listener names it.
import { PitchListener, renderNotes } from '../dist/index.js';

const tune = [60, 62, 64, 60];
const audio = renderNotes(tune.map((midi, i) => ({ midi, start: 0.2 + i * 0.4, duration: 0.4 })), { sampleRate: 44100 });
const listener = new PitchListener({ sampleRate: 44100 });
const heard = [];
for (let i = 0; i < audio.length; i += 512) heard.push(...listener.push(audio.subarray(i, i + 512), i / 44100));
const got = heard.map((n) => n.midi);
if (JSON.stringify(got) !== JSON.stringify(tune)) {
  console.error('mic-input smoke test failed: heard', got);
  process.exit(1);
}
console.log('mic-input smoke test passed: heard', got.join(' '), 'at 44.1 kHz');
