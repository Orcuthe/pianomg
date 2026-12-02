/**
 * @pianomg/practice-controls: big, child-friendly Web Components that drive a
 * @pianomg/practice-player PracticePlayer.
 */
import {
  ClickElement,
  HandsElement,
  LoopElement,
  PracticeControlsElement,
  TempoElement,
  TransportElement,
  ViewModeElement,
} from './elements.js';

export {
  ClickElement,
  HandsElement,
  LoopElement,
  PracticeControlsElement,
  TempoElement,
  TransportElement,
  ViewModeElement,
  describePosition,
  type HandsChoice,
} from './elements.js';
export { PlayerElement, BASE_CSS, type PlayerLike } from './base.js';

/** The tag names, and the classes behind them. */
export const ELEMENTS = {
  'pianomg-transport': TransportElement,
  'pianomg-tempo': TempoElement,
  'pianomg-hands': HandsElement,
  'pianomg-loop': LoopElement,
  'pianomg-click': ClickElement,
  'pianomg-view-mode': ViewModeElement,
  'pianomg-practice-controls': PracticeControlsElement,
} as const;

/** Register every element. Safe to call more than once. */
export function defineControls(registry: CustomElementRegistry = customElements): void {
  for (const [name, element] of Object.entries(ELEMENTS)) {
    if (!registry.get(name)) registry.define(name, element);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pianomg-transport': TransportElement;
    'pianomg-tempo': TempoElement;
    'pianomg-hands': HandsElement;
    'pianomg-loop': LoopElement;
    'pianomg-click': ClickElement;
    'pianomg-view-mode': ViewModeElement;
    'pianomg-practice-controls': PracticeControlsElement;
  }
}
