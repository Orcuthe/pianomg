import { keyboardLayout, type KeyRect } from '@pianomg/piano-roll';

export type KeyMark = 'right' | 'wrong' | 'answer' | 'held';

const COLOURS: Record<KeyMark, string> = { right: '#2f9e5f', wrong: '#d0312d', answer: '#2f9e5f', held: '#7d88ff' };

/**
 * A keyboard strip on a canvas: shows which keys were right, wrong, or the answer, and can be
 * tapped (pair it with `ScreenKeyboard` from @pianomg/midi-input, using `keyAt`).
 * It doesn't show letter names: the point is to read the stave.
 */
export class KeyStrip {
  private keys: KeyRect[] = [];
  private marks = new Map<number, KeyMark>();
  private height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private low = 36,
    private high = 84,
  ) {}

  /**
   * Show just the keys a set of notes needs, with a little either side: at least two octaves,
   * starting and ending on a C, so each key stays big enough to tap on a phone.
   */
  fit(midis: readonly number[]): void {
    if (midis.length === 0) return;
    let low = Math.min(...midis) - 2;
    let high = Math.max(...midis) + 2;
    low -= ((low % 12) + 12) % 12;
    high += (12 - (((high % 12) + 12) % 12)) % 12;
    while (high - low < 24) high += 12;
    this.low = Math.max(21, low);
    this.high = Math.min(108, high);
    this.draw();
  }

  mark(midi: number, mark: KeyMark | null): void {
    if (mark) this.marks.set(midi, mark);
    else this.marks.delete(midi);
    this.draw();
  }

  clear(): void {
    this.marks.clear();
    this.draw();
  }

  keyAt(x: number, y: number): number | null {
    // Black keys sit on top, and only reach 62% of the way down.
    const black = this.keys.find((k) => k.black && x >= k.x && x < k.x + k.width && y < this.height * 0.62);
    if (black) return black.midi;
    return this.keys.find((k) => !k.black && x >= k.x && x < k.x + k.width)?.midi ?? null;
  }

  draw(): void {
    const { canvas } = this;
    const ratio = globalThis.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    this.height = canvas.clientHeight || 120;
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(this.height * ratio)) canvas.height = Math.round(this.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.keys = keyboardLayout(this.low, this.high, width);
    ctx.clearRect(0, 0, width, this.height);
    for (const k of this.keys.filter((k) => !k.black)) {
      const mark = this.marks.get(k.midi);
      ctx.fillStyle = mark ? COLOURS[mark] : '#fbfbf8';
      ctx.fillRect(k.x, 0, k.width, this.height);
      ctx.strokeStyle = '#3a3a46';
      ctx.lineWidth = 1;
      ctx.strokeRect(k.x + 0.5, 0.5, k.width - 1, this.height - 1);
      if (k.midi === 60) {
        // A small dot on middle C, as a physical landmark, not a name.
        ctx.fillStyle = mark ? '#fff' : '#b9b9c6';
        ctx.beginPath();
        ctx.arc(k.x + k.width / 2, this.height - 12, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const k of this.keys.filter((k) => k.black)) {
      const mark = this.marks.get(k.midi);
      ctx.fillStyle = mark ? COLOURS[mark] : '#17171d';
      ctx.fillRect(k.x, 0, k.width, this.height * 0.62);
    }
  }
}
