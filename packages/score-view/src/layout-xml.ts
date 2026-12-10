/**
 * Rewrites a MusicXML score as a new run of bars: some bars repeated (a loop written out), empty bars added
 * (a lead-in before each round), repeat signs read straight through. The result is what the pupil plays, in
 * the order they play it, so it can be drawn as ordinary sheet music.
 */

/** A bar of the rewritten score: the 0-based index of a bar of the original, or null for an empty bar. */
export type LayoutBar = number | null;

/** The parts of the DOM this needs, so it runs in a browser or under a test with xmldom. */
export interface XmlTools {
  parse(text: string): Document;
  serialize(doc: Document): string;
}

function browserTools(): XmlTools {
  return {
    parse: (text) => new DOMParser().parseFromString(text, 'application/xml'),
    serialize: (doc) => new XMLSerializer().serializeToString(doc),
  };
}

const ATTRIBUTE_KEYS = ['divisions', 'key', 'time', 'staves'] as const;

/** The attributes in force: divisions, key, time, staves and a clef per staff, each kept as its XML text. */
type AttributeState = Map<string, Element>;

function elementChildren(el: Element, name?: string): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (!name || (n as Element).nodeName === name)) out.push(n as Element);
  }
  return out;
}

function text(el: Element | undefined, name: string): string {
  return el ? (elementChildren(el, name)[0]?.textContent ?? '').trim() : '';
}

function stateKey(el: Element): string {
  if (el.nodeName === 'clef') return `clef:${el.getAttribute('number') ?? '1'}`;
  if (el.nodeName === 'key' || el.nodeName === 'time') return `${el.nodeName}:${el.getAttribute('number') ?? ''}`;
  return el.nodeName;
}

function apply(state: AttributeState, measure: Element): void {
  for (const attributes of elementChildren(measure, 'attributes')) {
    for (const el of elementChildren(attributes)) {
      if ((ATTRIBUTE_KEYS as readonly string[]).includes(el.nodeName) || el.nodeName === 'clef') state.set(stateKey(el), el);
    }
  }
}

function same(a: Element | undefined, b: Element | undefined, tools: XmlTools): boolean {
  if (!a || !b) return a === b;
  const s = (e: Element) => tools.serialize(e as unknown as Document).replace(/\s+/g, '');
  return s(a) === s(b);
}

/** Length of a bar in divisions, from the time signature in force. */
function barDivisions(state: AttributeState): number {
  const divisions = Number(state.get('divisions')?.textContent) || 1;
  const time = [...state.entries()].find(([k]) => k.startsWith('time:'))?.[1];
  const beats = Number(text(time, 'beats')) || 4;
  const beatType = Number(text(time, 'beat-type')) || 4;
  return Math.max(1, Math.round((divisions * 4 * beats) / beatType));
}

/** Ties and slurs that would reach outside a run of consecutive bars have nothing to join, so they go. */
function trimUnmatched(measures: Element[]): void {
  const opened = new Map<string, Element[]>();
  const close = (key: string, el: Element) => {
    const list = opened.get(key);
    if (list?.length) list.pop();
    else el.parentNode?.removeChild(el);
  };
  for (const measure of measures) {
    for (const note of elementChildren(measure, 'note')) {
      const pitch = elementChildren(note, 'pitch')[0];
      const at = `${text(pitch, 'step')}${text(pitch, 'alter')}${text(pitch, 'octave')}|${text(note, 'staff')}`;
      for (const tie of elementChildren(note, 'tie')) {
        if (tie.getAttribute('type') === 'start') opened.set(`tie:${at}`, [...(opened.get(`tie:${at}`) ?? []), tie]);
        else close(`tie:${at}`, tie);
      }
      for (const notations of elementChildren(note, 'notations')) {
        for (const tied of elementChildren(notations, 'tied')) {
          if (tied.getAttribute('type') === 'start') opened.set(`tied:${at}`, [...(opened.get(`tied:${at}`) ?? []), tied]);
          else if (tied.getAttribute('type') === 'stop') close(`tied:${at}`, tied);
        }
        for (const slur of elementChildren(notations, 'slur')) {
          const key = `slur:${slur.getAttribute('number') ?? '1'}`;
          if (slur.getAttribute('type') === 'start') opened.set(key, [...(opened.get(key) ?? []), slur]);
          else if (slur.getAttribute('type') === 'stop') close(key, slur);
        }
      }
    }
  }
  for (const list of opened.values()) for (const el of list) el.parentNode?.removeChild(el);
}

/**
 * Mend MusicXML that OpenSheetMusicDisplay would draw wrongly. A `<direction>` with no `<direction-type>` (a bare
 * tempo, `<direction><sound tempo="120"/></direction>`, which some programs write) makes it leave out every note of
 * that bar, though the bar is played and judged: its `<sound>` is moved out to the bar, where it is allowed, and the
 * empty direction goes. Anything else is left as it is.
 */
export function repairMusicXml(xml: string, tools: XmlTools = browserTools()): string {
  if (!xml.includes('<direction')) return xml;
  const doc = tools.parse(xml);
  const root = doc.documentElement;
  if (!root || root.nodeName !== 'score-partwise') return xml;
  let mended = false;
  for (const part of elementChildren(root, 'part')) {
    for (const measure of elementChildren(part, 'measure')) {
      for (const direction of elementChildren(measure, 'direction')) {
        if (elementChildren(direction, 'direction-type').length) continue;
        for (const sound of elementChildren(direction, 'sound')) measure.insertBefore(sound, direction);
        measure.removeChild(direction);
        mended = true;
      }
    }
  }
  return mended ? tools.serialize(doc) : xml;
}

const JUMP_WORDS = /^(d\.\s?c\.|d\.\s?s\.|da capo|dal segno|to coda|al coda|fine\.?$)/i;

/** Repeat signs, first- and second-time bars and system or page breaks would mislead or get in the way. */
function straighten(measure: Element): void {
  for (const barline of elementChildren(measure, 'barline')) {
    const repeat = elementChildren(barline, 'repeat')[0];
    for (const el of [...elementChildren(barline, 'repeat'), ...elementChildren(barline, 'ending')]) barline.removeChild(el);
    if (repeat) {
      const style = elementChildren(barline, 'bar-style')[0];
      if (style) style.textContent = barline.getAttribute('location') === 'left' ? 'regular' : 'light-light';
    }
    if (elementChildren(barline).length === 0) measure.removeChild(barline);
  }
  for (const print of elementChildren(measure, 'print')) {
    print.removeAttribute('new-system');
    print.removeAttribute('new-page');
  }
  // Signs and words that send the player elsewhere (segno, coda, D.C., D.S., Fine, To Coda): written out, there is nowhere to go.
  for (const direction of elementChildren(measure, 'direction')) {
    const marks = elementChildren(direction, 'direction-type').flatMap((t) => elementChildren(t));
    const jump = marks.some(
      (w) => w.nodeName === 'segno' || w.nodeName === 'coda' || (w.nodeName === 'words' && JUMP_WORDS.test((w.textContent ?? '').trim())),
    );
    if (jump) measure.removeChild(direction);
  }
}

/**
 * Rewrite `xml` (score-partwise MusicXML) as the bars in `bars`, in that order. Each bar keeps its own bar
 * number, so a loop of bars 5–6 written out four times reads 5, 6, 5, 6…; empty bars have no number. Clefs, key and
 * time are restated where the music jumps, only if they differ from what is already in force. Repeat signs are
 * always taken out: playback reads them straight through.
 */
export function layoutMusicXml(xml: string, bars: readonly LayoutBar[], tools: XmlTools = browserTools()): string {
  const doc = tools.parse(xml);
  const root = doc.documentElement;
  if (!root || root.nodeName !== 'score-partwise') return xml;
  for (const part of elementChildren(root, 'part')) {
    const source = elementChildren(part, 'measure');
    // The attributes in force at the start of each bar of the original.
    const before: AttributeState[] = [];
    const running: AttributeState = new Map();
    for (const m of source) {
      before.push(new Map(running));
      apply(running, m);
    }
    const out: Element[] = [];
    const state: AttributeState = new Map();
    let previous: LayoutBar | undefined;
    let run: Element[] = [];
    const runs: Element[][] = [];
    let empties = 0;
    const seen = new Set<number>();
    for (const bar of bars) {
      let measure: Element;
      // What this bar expects to be in force before it starts.
      const wanted = bar === null ? null : before[bar];
      if (bar === null || !source[bar]) {
        measure = doc.createElement('measure');
        measure.setAttribute('number', `X${++empties}`);
        measure.setAttribute('implicit', 'yes');
        if (out.length === 0) {
          // An empty bar first: take the opening attributes, so the clefs are there from the start.
          const first = source.find((m) => elementChildren(m, 'attributes').length > 0);
          const attrs = first && elementChildren(first, 'attributes')[0];
          if (attrs) measure.appendChild(attrs.cloneNode(true));
          if (first) apply(state, first);
        }
        const length = barDivisions(state);
        const staves = Number(state.get('staves')?.textContent) || 1;
        for (let staff = 1; staff <= staves; staff++) {
          if (staff > 1) {
            const backup = doc.createElement('backup');
            const d = doc.createElement('duration');
            d.textContent = String(length);
            backup.appendChild(d);
            measure.appendChild(backup);
          }
          const note = doc.createElement('note');
          const rest = doc.createElement('rest');
          rest.setAttribute('measure', 'yes');
          note.appendChild(rest);
          for (const [name, value] of [['duration', String(length)], ['voice', String(staff === 1 ? 1 : 5)], ['staff', String(staff)]]) {
            const el = doc.createElement(name!);
            el.textContent = value!;
            note.appendChild(el);
          }
          measure.appendChild(note);
        }
        if (run.length) runs.push(run);
        run = [];
      } else {
        measure = source[bar]!.cloneNode(true) as Element;
        straighten(measure);
        // A bar drawn again doesn't need its tempo mark or dynamics again.
        if (seen.has(bar)) {
          for (const direction of elementChildren(measure, 'direction')) {
            const kinds = elementChildren(direction, 'direction-type').flatMap((t) => elementChildren(t).map((e) => e.nodeName));
            if (kinds.some((k) => k === 'metronome' || k === 'dynamics' || k === 'words')) measure.removeChild(direction);
          }
        }
        seen.add(bar);
        const jumped = previous === undefined || previous === null || previous !== bar - 1;
        // Restate whatever differs from what is in force, ahead of the bar's own attributes.
        const restate = doc.createElement('attributes');
        if (jumped && wanted) {
          for (const [key, el] of wanted) {
            if (same(state.get(key), el, tools)) continue;
            restate.appendChild(el.cloneNode(true));
            state.set(key, el);
          }
        }
        // Drop the bar's own clefs, key or time that are already in force, so they aren't drawn again mid-line.
        for (const attributes of elementChildren(measure, 'attributes')) {
          for (const el of elementChildren(attributes)) {
            if (el.nodeName !== 'divisions' && el.nodeName !== 'staves' && same(state.get(stateKey(el)), el, tools)) attributes.removeChild(el);
            else if ((ATTRIBUTE_KEYS as readonly string[]).includes(el.nodeName) || el.nodeName === 'clef') state.set(stateKey(el), el);
          }
          if (elementChildren(attributes).length === 0) measure.removeChild(attributes);
        }
        if (restate.firstChild) measure.insertBefore(restate, measure.firstChild);
        if (jumped && run.length) {
          runs.push(run);
          run = [];
        }
        run.push(measure);
      }
      out.push(measure);
      previous = bar;
    }
    if (run.length) runs.push(run);
    for (const r of runs) trimUnmatched(r);
    for (const m of source) part.removeChild(m);
    for (const m of out) part.appendChild(m);
  }
  return tools.serialize(doc);
}

/**
 * The bars of a loop written out: `copies` rounds of bars `from`–`to`, each after empty bars for the clicks before
 * it. `leadIn` is the number of empty bars before every round, or a list taken in turn (Copy me: `[1, 0]`, a bar of
 * clicks before PianOMG's round and none before the pupil's).
 */
export function loopLayout(from: number, to: number, copies: number, leadIn: number | readonly number[], first?: number): LayoutBar[] {
  const leads = typeof leadIn === 'number' ? [leadIn] : leadIn.length ? leadIn : [0];
  const out: LayoutBar[] = [];
  for (let c = 0; c < copies; c++) {
    const lead = c === 0 && first !== undefined ? first : leads[c % leads.length]!;
    for (let i = 0; i < lead; i++) out.push(null);
    for (let b = from; b <= to; b++) out.push(b);
  }
  return out;
}
