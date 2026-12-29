/**
 * Costumes for the echo-and-chase game. The game is always the same: someone plays a short passage, the
 * pupil echoes it in rounds from slow to full speed, racing something along the passage's path (chase.ts).
 * Only the clothes change: who teaches it, what the pupil steers, what chases them, and the words, colours
 * and sounds. The spell, at the Mage's Tower, is the first; the others are for quests, chosen to suit the
 * quest's setting (names change the story and the look, never the rules).
 */

/** The settings a quest can have; the village is where the tower stands. */
export type Setting = 'village' | 'forest' | 'sea' | 'mountains' | 'ruins';

export interface Costume {
  id: string;
  /** What it's called, in a list or on a quest map. */
  title: string;
  settings: readonly Setting[];
  /** Who plays it first ("the mage"); what the pupil steers ("your wand"); what chases ("the ember"). */
  teacher: string;
  leader: string;
  chaser: string;
  /** What it's called once learnt ("spell"), for "a new spell", "the spell". */
  thing: string;
  /** Words at each moment. */
  words: {
    /** The first playing, at full speed. */
    intro(name: string): string;
    /** A wrong key. */
    wrong: string;
    /** Caught. */
    caught: string;
    /** A round passed. */
    passed: string;
    /** Learnt for good. */
    learnt(name: string): string;
  };
  /** Colours: the path as played, the teacher's playing, the chaser, the leader. */
  colours: { lit: string; demo: string; chaser: string; leader: string };
}

export const COSTUMES: readonly Costume[] = [
  {
    id: 'spell',
    title: 'A spell',
    settings: ['village', 'forest', 'sea', 'mountains', 'ruins'],
    teacher: 'the mage',
    leader: 'your wand',
    chaser: 'the ember',
    thing: 'spell',
    words: {
      intro: (name) => `The mage casts ${name}. Listen, and watch its shape.`,
      wrong: 'A wrong key: your wand freezes!',
      caught: 'The ember caught your wand: the spell fizzled. Again!',
      passed: 'Round passed! The spell glows brighter.',
      learnt: (name) => `${name}: learnt!`,
    },
    colours: { lit: '#e0a526', demo: '#8b7cf6', chaser: '#e8452c', leader: '#7a4cff' },
  },
  {
    id: 'rockslide',
    title: 'The rockslide',
    settings: ['mountains', 'ruins'],
    teacher: 'the mountain guide',
    leader: 'you',
    chaser: 'the rockslide',
    thing: 'path',
    words: {
      intro: (name) => `The guide hops the stepping stones of ${name}. Watch where they lead.`,
      wrong: 'A wrong stone: you wobble!',
      caught: 'The rocks rumbled past: back to the start. Again!',
      passed: 'Across! The path is clearer now.',
      learnt: (name) => `${name}: you know the way!`,
    },
    colours: { lit: '#c9893a', demo: '#7aa0c4', chaser: '#6b5a48', leader: '#3d6b3a' },
  },
  {
    id: 'whirlpool',
    title: 'The whirlpool',
    settings: ['sea'],
    teacher: 'the old boatman',
    leader: 'your boat',
    chaser: 'the whirlpool',
    thing: 'crossing',
    words: {
      intro: (name) => `The boatman rows ${name}. Follow his oars.`,
      wrong: 'A wrong stroke: your boat spins!',
      caught: 'The whirlpool pulled you back. Again!',
      passed: 'Through the current! The crossing is clearer.',
      learnt: (name) => `${name}: you can row it blindfold!`,
    },
    colours: { lit: '#2f9fb5', demo: '#8b7cf6', chaser: '#1d4e89', leader: '#f2f2f2' },
  },
  {
    id: 'lantern',
    title: 'The lantern trail',
    settings: ['forest', 'ruins'],
    teacher: 'the lamplighter',
    leader: 'your lantern',
    chaser: 'the dark',
    thing: 'trail',
    words: {
      intro: (name) => `The lamplighter lights ${name}, lamp by lamp. Watch the way.`,
      wrong: 'A wrong lamp: your lantern flickers!',
      caught: 'The dark caught up and the lamps went out. Again!',
      passed: 'The trail burns brighter!',
      learnt: (name) => `${name}: the trail is lit for good!`,
    },
    colours: { lit: '#f5c542', demo: '#9cc7a4', chaser: '#3a2f55', leader: '#ffe9a8' },
  },
  {
    id: 'rune-lock',
    title: 'The rune lock',
    settings: ['ruins', 'mountains'],
    teacher: 'the rune-keeper',
    leader: 'your key',
    chaser: 'the falling gate',
    thing: 'lock',
    words: {
      intro: (name) => `The rune-keeper sounds ${name}, rune by rune. Watch the pattern.`,
      wrong: 'A wrong rune: your key sticks!',
      caught: 'The gate came down. Again!',
      passed: 'More runes glow! The lock is loosening.',
      learnt: (name) => `${name}: the lock is open!`,
    },
    colours: { lit: '#4fc3c8', demo: '#c49b5a', chaser: '#8a3b2a', leader: '#e8e2cf' },
  },
  {
    id: 'creature-call',
    title: "The creature's call",
    settings: ['forest', 'mountains', 'sea'],
    teacher: 'the creature',
    leader: 'your call',
    chaser: 'the mist',
    thing: 'call',
    words: {
      intro: (name) => `A shy creature sings ${name}. Answer it, and it may trust you.`,
      wrong: 'A wrong note: the creature tilts its head!',
      caught: 'The mist rolled in and the creature hid. Again, gently!',
      passed: 'It comes a little closer!',
      learnt: (name) => `${name}: the creature is your friend!`,
    },
    colours: { lit: '#7bc96f', demo: '#e0a526', chaser: '#a9b4bd', leader: '#d98bb5' },
  },
];

export const costume = (id: string): Costume => COSTUMES.find((c) => c.id === id) ?? COSTUMES[0]!;

/** The costumes that suit a setting. */
export const costumesFor = (setting: Setting): Costume[] => COSTUMES.filter((c) => c.settings.includes(setting));
