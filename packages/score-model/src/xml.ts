import { DOMParser } from '@xmldom/xmldom';

/** Minimal element interface shared by xmldom and the browser DOM. */
export interface XmlElement {
  nodeName: string;
  nodeType: number;
  childNodes: ArrayLike<XmlElement>;
  textContent: string | null;
  getAttribute(name: string): string | null;
}

export function parseXml(text: string): XmlElement {
  const errors: string[] = [];
  let root: XmlElement | null = null;
  try {
    const doc = new DOMParser({
      onError: (level: string, message: string) => {
        if (level === 'error' || level === 'fatalError') errors.push(message);
      },
    }).parseFromString(text, 'text/xml');
    root = doc.documentElement as unknown as XmlElement | null;
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  if (!root || errors.length > 0) {
    throw new ScoreParseError(`Could not read the MusicXML: ${errors[0] ?? 'no root element'}`);
  }
  return root;
}

export class ScoreParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScoreParseError';
  }
}

export function elements(parent: XmlElement): XmlElement[] {
  const out: XmlElement[] = [];
  const nodes = parent.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (n.nodeType === 1) out.push(n);
  }
  return out;
}

export function children(parent: XmlElement, name: string): XmlElement[] {
  return elements(parent).filter((e) => e.nodeName === name);
}

export function child(parent: XmlElement, name: string): XmlElement | undefined {
  return elements(parent).find((e) => e.nodeName === name);
}

/** Follow a path of child names, such as ["work", "work-title"]. */
export function path(parent: XmlElement, names: string[]): XmlElement | undefined {
  let el: XmlElement | undefined = parent;
  for (const name of names) {
    if (!el) return undefined;
    el = child(el, name);
  }
  return el;
}

export function text(parent: XmlElement, name: string): string | undefined {
  const t = child(parent, name)?.textContent?.trim();
  return t === undefined || t === '' ? undefined : t;
}

export function num(parent: XmlElement, name: string): number | undefined {
  const t = text(parent, name);
  if (t === undefined) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}
