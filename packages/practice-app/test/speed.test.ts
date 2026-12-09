import { describe, expect, it } from 'vitest';
import { roundSpeed, speedStep, stepSpeed } from '../src/speed.js';

describe('speed steps', () => {
  it('Casual moves 5% at a time, Traditional 10%', () => {
    expect(speedStep('casual')).toBe(0.05);
    expect(speedStep('traditional')).toBe(0.1);
    expect(stepSpeed(0.75, 1, 0.05)).toBe(0.8);
    expect(stepSpeed(0.75, -1, 0.05)).toBe(0.7);
    expect(stepSpeed(0.7, 1, 0.1)).toBe(0.8);
  });

  it('lands on the steps from an in-between speed, and stays between 30% and full speed', () => {
    expect(stepSpeed(0.75, 1, 0.1)).toBe(0.8);
    expect(stepSpeed(0.75, -1, 0.1)).toBe(0.7);
    expect(stepSpeed(0.97, 1, 0.05)).toBe(1);
    expect(stepSpeed(1, 1, 0.05)).toBe(1);
    expect(stepSpeed(1.2, -1, 0.1)).toBe(1);
    expect(stepSpeed(0.3, -1, 0.05)).toBe(0.3);
  });
});

describe('a loop speeding up', () => {
  it('goes a step faster after a good round, up to full speed, then stays', () => {
    expect(roundSpeed(0.75, 85, 0.05, 0.75)).toBe(0.8);
    expect(roundSpeed(0.95, 90, 0.05, 0.75)).toBe(1);
    expect(roundSpeed(1, 95, 0.05, 0.75)).toBeNull();
  });

  it('keeps the speed after an ok round, and slows a step after a poor one, not far below where it started', () => {
    expect(roundSpeed(0.8, 70, 0.05, 0.75)).toBeNull();
    expect(roundSpeed(0.8, 50, 0.05, 0.75)).toBe(0.75);
    expect(roundSpeed(0.65, 40, 0.05, 0.75)).toBeNull();
  });
});
