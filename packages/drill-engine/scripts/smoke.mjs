// Checks that the built package loads in plain Node (ESM) and runs a whole drill with a pretend learner.
import { DRILL_STYLES, DrillSession, NOTE_SETS, StatsBook, seededRandom, simulate } from '../dist/index.js';

const stats = new StatsBook();
const drill = new DrillSession({ ...DRILL_STYLES.accuracy, pool: NOTE_SETS.landmarksAndNeighbours(), stats, random: seededRandom(1) });
const summary = simulate(drill, { accuracy: 0.9, reaction: 1.2 }, { random: seededRandom(2) });
if (summary.items !== 20) throw new Error(`expected 20 items, got ${summary.items}`);
if (stats.all().length === 0) throw new Error('nothing was recorded');
console.log(`smoke ok: ${summary.items} items, ${Math.round(summary.firstTryRate * 100)}% first try, typical ${summary.typicalReaction?.toFixed(2)} s`);
