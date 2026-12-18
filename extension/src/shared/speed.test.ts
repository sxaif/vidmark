import { describe, expect, it } from 'vitest';
import {
  MAX_PLAYBACK_SPEED,
  MIN_PLAYBACK_SPEED,
  clampSpeed,
  formatSpeed,
  stepSpeed,
} from './speed';

describe('speed', () => {
  it('clamps speed into the supported range', () => {
    expect(clampSpeed(0)).toBe(MIN_PLAYBACK_SPEED);
    expect(clampSpeed(-5)).toBe(MIN_PLAYBACK_SPEED);
    expect(clampSpeed(99)).toBe(MAX_PLAYBACK_SPEED);
    expect(clampSpeed(2.5)).toBe(2.5);
  });

  it('falls back to 1x for non-finite values', () => {
    expect(clampSpeed(Number.NaN)).toBe(1);
    expect(clampSpeed(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('rounds to two decimal places', () => {
    expect(clampSpeed(1.234)).toBe(1.23);
    expect(clampSpeed(1.235)).toBe(1.24);
  });

  it('steps speed with boundary clamping', () => {
    expect(stepSpeed(1, 1)).toBe(1.25);
    expect(stepSpeed(1, -1)).toBe(0.75);
    expect(stepSpeed(MIN_PLAYBACK_SPEED, -1)).toBe(MIN_PLAYBACK_SPEED);
    expect(stepSpeed(MAX_PLAYBACK_SPEED, 1)).toBe(MAX_PLAYBACK_SPEED);
  });

  it('formats speed labels without trailing zeros', () => {
    expect(formatSpeed(1)).toBe('1x');
    expect(formatSpeed(1.25)).toBe('1.25x');
    expect(formatSpeed(0.5)).toBe('0.5x');
    expect(formatSpeed(99)).toBe('16x');
    expect(formatSpeed(0)).toBe('0.1x');
  });
});
